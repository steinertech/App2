import { GRID_PAGE_ROW_COUNT_DEFAULT, GRID_PAGE_ROW_COUNT_MAX, GRID_TABLE_INDEX_NAVIGATOR, GRID_TABLE_INDEX_DATA, GRID_TABLE_INDEX_FOOTER, GRID_TABLE_INDEX_TOOLBAR, GridCellDto, GridCellEnum, GridCommandEnum, GridControlEnum, GridDto, GridModifyDto, GridPatchDto, GridPatchEnum, gridPlaneGrids, GridRowDto, GridSortDto, GridStateDto, GridTableDto } from '../../dto/shared/grid-dto.js';
import { titleCase } from './util-main.js';
import { GridConfigColumnDto, GridConfigTypeEnum } from '../../dto/grid-config-dto.js';

/** Placeholder of the load or patch time (with its label) in GridDto.titleDebug, replaced by gridLoadTimeSet once the whole response is rendered. */
export const GRID_LOAD_TIME_PLACEHOLDER = '{loadTime}';

/** Returns GridDto.tables: tables[0] toolbarRows, tables[1] dataRows, tables[2] navigatorRows and, if given, tables[3] footerRows (e.g. a dialog's Ok and Cancel buttons). */
export function gridTables(toolbarRows: GridRowDto[], dataRows: GridRowDto[], navigatorRows: GridRowDto[] = [], footerRows?: GridRowDto[]): GridTableDto[] {
  const result: GridTableDto[] = [];
  result[GRID_TABLE_INDEX_TOOLBAR] = { rows: toolbarRows };
  result[GRID_TABLE_INDEX_DATA] = { rows: dataRows };
  result[GRID_TABLE_INDEX_NAVIGATOR] = { rows: navigatorRows };
  if (footerRows !== undefined) {
    result[GRID_TABLE_INDEX_FOOTER] = { rows: footerRows };
  }
  return result;
}

/** Row with a GridControlEnum.Navigator (Reload, Save and New buttons). Goes into GridDto.tables[2] (see gridTables). */
export function gridNavigatorRow(): GridRowDto {
  return { cells: [{ cellEnum: GridCellEnum.Control, controls: [{ name: 'Navigator', controlEnum: GridControlEnum.Navigator }] }] };
}

export function gridFindRow(columnNames: (string | undefined)[]): GridRowDto {
  return {
    cells: columnNames.map((columnName): GridCellDto =>
      columnName !== undefined
        ? { cellEnum: GridCellEnum.Search, columnName, placeholder: 'Search' }
        : { cellEnum: GridCellEnum.Empty },
    ),
  };
}

/**
 * Returns the columns to render: if GridStateDto.columnNames is defined only those columns (in columnNames order;
 * names not found in columns are ignored, since they come back from the client), otherwise all columns.
 * Columns with isHide are never returned, so they are not sent to App.Web (nor accepted from it).
 */
export function gridColumns(columns: GridConfigColumnDto[], state?: GridStateDto): GridConfigColumnDto[] {
  const visibleColumns = columns.filter((column) => !column.isHide);
  const columnNames = state?.columnNames;
  if (columnNames === undefined) {
    return visibleColumns;
  }
  return columnNames
    .map((columnName) => visibleColumns.find((column) => column.columnName === columnName))
    .filter((column): column is GridConfigColumnDto => column !== undefined);
}

/**
 * Filter-Sort-Page: returns the rows of the current page plus the effective paging state (pageIndex, pageCount, pageRowCount, and selectedRowIndex, 0 if unset and the page has rows; merge it into the response's GridStateDto).
 * Only the columns rendered by gridColumns(columns, state) take part, since filters and sort come back from the client:
 * - Filter: every GridStateDto.filters entry must match (see gridFspFilterMatch).
 * - Sort: by GridStateDto.sort, using the column's columnNameSort value and valueCompare if set. Rows without a value come last; equal values keep their original order.
 * - Page: pageRowCount defaults to 5 (max 10); pageIndex is clamped to the existing pages; pageCount is the number of pages after the filter (at least 1).
 * - Select: selectedRowIndex is kept if set, otherwise 0 (the first row of the page) if the page has rows.
 */
export function gridFsp<T extends object>(rows: T[], columns: GridConfigColumnDto[], state: GridStateDto | undefined): { rows: T[]; state: GridStateDto } {
  const renderedColumns = gridColumns(columns, state);
  const value = (row: T, columnName: string): unknown => gridRowValue(row, columns.find((column) => column.columnName === columnName) ?? { columnName });

  // Filter
  let result = rows;
  for (const [columnName, filter] of Object.entries(state?.filters ?? {})) {
    const column = renderedColumns.find((column) => column.columnName === columnName);
    if (column !== undefined && typeof filter === 'string' && filter.trim() !== '') {
      result = result.filter((row) => gridFspFilterMatch(value(row, columnName), filter.trim(), column));
    }
  }

  // Sort
  const sortColumn = renderedColumns.find((column) => column.columnName === state?.sort?.columnName);
  if (sortColumn?.columnName !== undefined) {
    const sortColumnName = sortColumn.columnNameSort ?? sortColumn.columnName;
    const valueCompare = columns.find((column) => column.columnName === sortColumnName)?.valueCompare ?? sortColumn.valueCompare;
    const direction = state?.sort?.isSortAsc === false ? -1 : 1;
    result = [...result].sort((a, b) => gridFspCompare(value(a, sortColumnName), value(b, sortColumnName), direction, valueCompare));
  }

  // Page
  const pageRowCountState = Math.trunc(state?.pageRowCount ?? GRID_PAGE_ROW_COUNT_DEFAULT);
  const pageRowCount = Number.isFinite(pageRowCountState) ? Math.min(Math.max(pageRowCountState, 1), GRID_PAGE_ROW_COUNT_MAX) : GRID_PAGE_ROW_COUNT_DEFAULT;
  const pageCount = Math.max(1, Math.ceil(result.length / pageRowCount));
  const pageIndexState = Math.trunc(state?.pageIndex ?? 0);
  const pageIndex = Number.isFinite(pageIndexState) ? Math.min(Math.max(pageIndexState, 0), pageCount - 1) : 0;
  const pageRows = result.slice(pageIndex * pageRowCount, (pageIndex + 1) * pageRowCount);

  // Selected row: the first one of the page if none is selected (e.g. on first load, or after App.Web cleared it on filter, sort or paging).
  const selectedRowIndex = state?.selectedRowIndex ?? (pageRows.length > 0 ? 0 : undefined);

  return {
    rows: pageRows,
    state: { pageIndex, pageCount, pageRowCount, selectedRowIndex },
  };
}

/** Returns the raw value of column in row: GridConfigColumnDto.rowToValue(row) if set, otherwise row[columnName]. */
export function gridRowValue(row: object, column: GridConfigColumnDto): unknown {
  return column.rowToValue !== undefined ? column.rowToValue(row) : (row as Record<string, unknown>)[column.columnName ?? ''];
}

/** Sets the raw value of column on row: row[columnName] = value. */
export function gridRowValueSet(row: object, column: GridConfigColumnDto, value: unknown): void {
  (row as Record<string, unknown>)[column.columnName ?? ''] = value;
}

/** Returns the cell text of a column's raw value: "" if the value is missing (undefined or null), otherwise GridConfigColumnDto.valueToText(value) if set, else valueToTextDefault(value). */
export function gridCellText(value: unknown, column: GridConfigColumnDto): string {
  if (value === undefined || value === null) {
    return '';
  }
  return (column.valueToText ?? valueToTextDefault)(value);
}

/** Returns the cellEnum and options of column's cell in row: a Label cell if GridConfigColumnDto.isReadOnly, a Select cell if GridConfigColumnDto.rowToOptions(row) returns options, otherwise an Edit cell. */
export function gridCellEditable(row: object, column: GridConfigColumnDto): Pick<GridCellDto, 'cellEnum' | 'options'> {
  if (column.isReadOnly) {
    return { cellEnum: GridCellEnum.Label };
  }
  const options = column.rowToOptions?.(row);
  return options !== undefined ? { cellEnum: GridCellEnum.Select, options } : { cellEnum: GridCellEnum.Edit };
}

/**
 * Returns the column's raw value of a cell text (e.g. GridModifyDto.textModified): GridConfigColumnDto.valueFromText(text) if set, else valueFromTextDefault(text)
 * for a Number, Boolean or Default column, else text itself. undefined stays undefined. Throws if the value of a Number or Boolean column (GridConfigColumnDto.typeEnum) is
 * of another type; an empty text may give a missing value, which clears the cell.
 */
export function gridCellValue(text: string | undefined, column: GridConfigColumnDto): unknown {
  if (text === undefined) {
    return undefined;
  }
  const isNumber = column.typeEnum === GridConfigTypeEnum.Number;
  const isBoolean = column.typeEnum === GridConfigTypeEnum.Boolean;
  const isDefault = column.typeEnum === GridConfigTypeEnum.Default;
  const valueFromText = column.valueFromText ?? (isNumber || isBoolean || isDefault ? valueFromTextDefault : undefined);
  const result = valueFromText !== undefined ? valueFromText(text) : text;
  if (text.trim() === '' && (result === undefined || result === null)) {
    return result;
  }
  const columnText = column.text ?? titleCase(column.columnName) ?? '';
  if (isNumber && !Number.isFinite(result)) {
    throw new Error(`${columnText} "${text}" is not a number!`);
  }
  if (isBoolean && typeof result !== 'boolean') {
    throw new Error(`${columnText} "${text}" is not Yes or No!`);
  }
  return result;
}

/** Returns the number a filter operand of a number value stands for (parsed by GridConfigColumnDto.valueFromText if set, e.g. "5.6kg" → 5600), or undefined if it isn't one. */
function gridFspFilterNumber(text: string, column: GridConfigColumnDto): number | undefined {
  let result: unknown;
  try {
    result = column.valueFromText !== undefined ? column.valueFromText(text.trim()) : text.trim() !== '' ? Number(text) : undefined;
  } catch {
    // Not parsable: the filter falls back to a partial text match.
    return undefined;
  }
  return typeof result === 'number' && Number.isFinite(result) ? result : undefined;
}

/**
 * Returns true if value matches filter (trimmed, not empty). Rows without a value never match. Decided by GridConfigColumnDto.valueFilter if set, else by valueFilterDefault
 * for a Default column (GridConfigColumnDto.typeEnum), otherwise:
 * Text: case-insensitive partial match on the cell text (see gridCellText, so e.g. "kg" matches a value shown as "5.6kg").
 * Number: ">10", ">=10", "<10", "<=10", "=10" compare, "10..20" is an inclusive range (operands are parsed by the column's valueFromText
 * if set, e.g. ">5.6kg"); anything else (e.g. "15") is a partial match on the cell text like a text value.
 */
function gridFspFilterMatch(value: unknown, filter: string, column: GridConfigColumnDto): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  const valueFilter = column.valueFilter ?? (column.typeEnum === GridConfigTypeEnum.Default ? valueFilterDefault : undefined);
  if (valueFilter !== undefined) {
    return valueFilter(value, filter);
  }
  if (typeof value === 'number') {
    const range = filter.match(/^(.+?)\s*\.\.\s*(.+)$/);
    const rangeFrom = range !== null ? gridFspFilterNumber(range[1], column) : undefined;
    const rangeTo = range !== null ? gridFspFilterNumber(range[2], column) : undefined;
    if (rangeFrom !== undefined && rangeTo !== undefined) {
      return value >= rangeFrom && value <= rangeTo;
    }
    const compare = filter.match(/^(>=|<=|>|<|=)\s*(.+)$/);
    const number = compare !== null ? gridFspFilterNumber(compare[2], column) : undefined;
    if (compare !== null && number !== undefined) {
      switch (compare[1]) {
        case '>=': return value >= number;
        case '<=': return value <= number;
        case '>': return value > number;
        case '<': return value < number;
        default: return value === number;
      }
    }
  }
  return gridCellText(value, column).toLowerCase().includes(filter.toLowerCase());
}

/**
 * Default filter function to plug in as GridConfigColumnDto.valueFilter, or to call from a custom one. Filters by the raw value only.
 * Number: ">10", ">=10", "<10", "<=10", "=10" compare, "10..20" is an inclusive range. Anything else: case-insensitive partial match on valueToTextDefault(value)
 * (e.g. "yes" matches true).
 */
export function valueFilterDefault(value: unknown, filter: string): boolean {
  if (typeof value === 'number') {
    const number = '(-?\\d+(?:\\.\\d+)?)';
    const range = filter.match(new RegExp(`^${number}\\s*\\.\\.\\s*${number}$`));
    if (range !== null) {
      return value >= Number(range[1]) && value <= Number(range[2]);
    }
    const compare = filter.match(new RegExp(`^(>=|<=|>|<|=)\\s*${number}$`));
    if (compare !== null) {
      const operand = Number(compare[2]);
      switch (compare[1]) {
        case '>=': return value >= operand;
        case '<=': return value <= operand;
        case '>': return value > operand;
        case '<': return value < operand;
        default: return value === operand;
      }
    }
  }
  return valueToTextDefault(value).toLowerCase().includes(filter.toLowerCase());
}

/**
 * Default compare function to plug in as GridConfigColumnDto.valueCompare, or to call from a custom one. Ascending by the raw values: numbers by value, then
 * anything else as text (case-insensitive, digits by numeric value), e.g. 2, 10, 'a', 'b'.
 */
export function valueCompareDefault(a: unknown, b: unknown): number {
  const isNumberA = typeof a === 'number';
  const isNumberB = typeof b === 'number';
  if (isNumberA && isNumberB) {
    return a - b;
  }
  if (isNumberA !== isNumberB) {
    return isNumberA ? -1 : 1;
  }
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

/** Default value to text function to plug in as GridConfigColumnDto.valueToText, or to call from a custom one: "" for a missing (undefined or null) value, "Yes" or "No" for a boolean, otherwise String(value). */
export function valueToTextDefault(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  return String(value);
}

/**
 * Default value from text function to plug in as GridConfigColumnDto.valueFromText, or to call from a custom one: undefined for an empty text, a boolean for
 * "Yes" or "No" (case-insensitive), a number for a decimal number (e.g. "10", "-2.5"), otherwise the text itself.
 */
export function valueFromTextDefault(text: string): unknown {
  const textTrim = text.trim();
  if (textTrim === '') {
    return undefined;
  }
  if (textTrim.toLowerCase() === 'yes') {
    return true;
  }
  if (textTrim.toLowerCase() === 'no') {
    return false;
  }
  return /^-?\d+(\.\d+)?$/.test(textTrim) ? Number(textTrim) : text;
}

/** Compares a and b for sorting in direction (1 asc, -1 desc). Values are compared by valueCompare (GridConfigColumnDto.valueCompare). Missing values come last in both directions. */
export function gridFspCompare(a: unknown, b: unknown, direction: number, valueCompare: GridConfigColumnDto['valueCompare'] = valueCompareDefault): number {
  const isMissingA = a === undefined || a === null;
  const isMissingB = b === undefined || b === null;
  if (isMissingA || isMissingB) {
    return Number(isMissingA) - Number(isMissingB);
  }
  return valueCompare(a, b) * direction;
}

export function gridHeaderCell(column: string | undefined, sort?: GridSortDto, text?: string): GridCellDto {
  const cell: GridCellDto = { cellEnum: GridCellEnum.Header, text: text ?? titleCase(column), columnName: column };
  if (sort && sort.columnName === column) {
    cell.isSortAsc = sort.isSortAsc;
  }
  return cell;
}

/**
 * Walks gridDto and every GridDto nested under it (via gridPlaneGrids) for the GridPlaneDto whose grids contain a GridDto
 * with the given controlName command, and sets that GridPlaneDto to null in its immediate parent's planes list (other planes keep their index).
 * Returns true if found and removed.
 */
export function gridRemoveCommand(gridDto: GridDto, controlName: string): boolean {
  for (const parentGridDto of gridPlaneGrids({ grids: [gridDto] })) {
    const planes = parentGridDto.planes ?? [];
    const planesIndex = planes.findIndex((gridPlane) => (gridPlane?.grids ?? []).some((nestedGridDto) => gridIsCommand(nestedGridDto, controlName)));
    if (planesIndex !== -1) {
      planes[planesIndex] = null;
      return true;
    }
  }

  return false;
}

/** Walks gridDto and every GridDto nested under it (via gridPlaneGrids) for the first one whose own command matches controlName. */
export function gridFindCommand(gridDto: GridDto, controlName: string): GridDto | undefined {
  return gridPlaneGrids({ grids: [gridDto] }).find((nestedGridDto) => gridIsCommand(nestedGridDto, controlName));
}

/** Whether gridDto or a GridDto nested under it (e.g. its Delete confirmation or Filter Multi lookup) has a command. */
export function gridHasCommand(gridDto: GridDto): boolean {
  return gridPlaneGrids({ grids: [gridDto] }).some((nestedGridDto) => nestedGridDto.command !== undefined);
}

/**
 * Returns the detail grid gridDto to be rebuilt with the rows of another master row: on the first page with no selection, sort or filter (gridFsp then selects its first row),
 * without the pending command, unsaved modifies and an open lookup or dialog.
 */
export function gridDetailReset(gridDto: GridDto): GridDto {
  return {
    ...gridDto,
    command: undefined,
    modifies: undefined,
    planes: undefined,
    state: { ...gridDto.state, selectedRowIndex: undefined, selectedColumnName: undefined, selectedMultis: undefined, pageIndex: 0, sort: undefined, sortStack: undefined, filters: undefined, filterStacks: undefined, filterMultis: undefined },
  };
}

export function gridIsCommand(gridDto: GridDto, controlName: string): boolean {
  return gridDto.command?.commandEnum === GridCommandEnum.Control && gridDto.command.controlName === controlName;
}

/** Returns GridSortDto.isSortAsc after a click on the header of columnName: ascending for a new column, otherwise the direction toggled. */
function gridSortAscNext(sort: GridSortDto | undefined, columnName: string): boolean {
  return sort?.columnName === columnName ? !sort.isSortAsc : true;
}

export function gridCommandSort(gridDto: GridDto): void {
  if (gridDto.command?.commandEnum !== GridCommandEnum.Sort) {
    return;
  }

  const columnName = gridDto.command.columnName;
  if (columnName === undefined) {
    return;
  }

  const isSortAsc = gridSortAscNext(gridDto.state?.sort, columnName);
  // Sort changed: back to the first page, with no row selected.
  gridDto.state = { ...gridDto.state, sort: { columnName, isSortAsc }, pageIndex: 0, selectedRowIndex: undefined, selectedColumnName: undefined, selectedMultis: undefined };
}

/** Handles GridCommandEnum.SortStack like gridCommandSort, but in GridStateDto.sortStack; page and selection are kept, since it only sorts the rows within each document of the stack layout. */
export function gridCommandSortStack(gridDto: GridDto): void {
  if (gridDto.command?.commandEnum !== GridCommandEnum.SortStack) {
    return;
  }

  const columnName = gridDto.command.columnName;
  if (columnName === undefined) {
    return;
  }

  const isSortAsc = gridSortAscNext(gridDto.state?.sortStack, columnName);
  gridDto.state = { ...gridDto.state, sortStack: { columnName, isSortAsc } };
}

/** Returns true if one or more GridStateDto.selectedMultis entries are true. */
export function gridIsAnySelectedMulti(gridDto: GridDto): boolean {
  return (gridDto.state?.selectedMultis ?? []).some((isSelected) => isSelected === true);
}

/** Returns the GridStateDto.rowKeys entry (by GridModifyDto.rowIndex) of a modify of an existing row (not isNew) of gridDto. Throws if it is missing, so a change is never silently dropped. */
export function gridModifyRowKey(gridDto: GridDto, modify: GridModifyDto): string {
  // Comes from App.Web.
  const rowKey: unknown = modify.rowIndex !== undefined ? gridDto.state?.rowKeys?.[modify.rowIndex] : undefined;
  if (typeof rowKey !== 'string') {
    throw new Error('Changes could not be saved, please reload the page!');
  }
  return rowKey;
}

/** Returns the GridStateDto.rowKeys of the rows whose GridStateDto.selectedMultis entry is true. */
export function gridSelectedMultiRowKeys(gridDto: GridDto): string[] {
  const rowKeys = gridDto.state?.rowKeys ?? [];
  return (gridDto.state?.selectedMultis ?? [])
    .map((isSelected, rowIndex) => (isSelected ? rowKeys[rowIndex] : undefined))
    .filter((rowKey): rowKey is string => rowKey !== undefined);
}

/** Enables the DeleteMulti button if one or more rows are selected. */
export async function gridPatchDeleteMulti(request: Request, gridDto: GridDto): Promise<GridDto> {
  return {
    // Shows the patch time on the loaded grid.
    titleDebug: GRID_LOAD_TIME_PLACEHOLDER,
    patches: [{ patchEnum: GridPatchEnum.Control, name: 'DeleteMulti', isDisabled: !gridIsAnySelectedMulti(gridDto) } satisfies GridPatchDto],
  };
}
