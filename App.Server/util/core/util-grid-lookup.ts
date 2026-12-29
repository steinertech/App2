import { GRID_PLANE_INDEX_LOOKUP, GridCommandEnum, GridControlEnum, GridDto, GridPlaneDto, GridStateDto } from '../../dto/shared/grid-dto.js';
import { GridConfigColumnDto, GridConfigDto, GridConfigTypeEnum } from '../../dto/grid-config-dto.js';
import { gridCellText, gridColumns, gridCommandSort, gridFsp, gridFspCompare, gridRowValue } from './util-grid.js';
import { gridRender } from './util-grid-render.js';
import { titleCase } from './util-main.js';

// Lookup grids (gridDto.planes[0]): the multi select lookup (gridLoadLookupMulti) and those built on it, Column Chooser and Filter Multi.
// Kept apart from util-grid.ts, which util-grid-render.ts imports.

/**
 * Sets lookupPlane (e.g. Column Chooser, see gridColumnChooserLoad, or Filter Multi, see gridFilterMultiLoad) as gridDto.planes[0], or sets planes[0] to null if undefined.
 * App dialogs at planes[1] and up are kept; planes becomes undefined if all entries are null.
 */
export function gridLookupSet(gridDto: GridDto, lookupPlane: GridPlaneDto | undefined): void {
  const planes = [...(gridDto.planes ?? [])];
  planes[GRID_PLANE_INDEX_LOOKUP] = lookupPlane ?? null;
  gridDto.planes = planes.some((gridPlane) => gridPlane !== null) ? planes : undefined;
}

/** GridPlaneDto.planeName of the Column Chooser lookup (gridDto.planes[0]). */
export const GRID_PLANE_COLUMN_CHOOSER = 'columnChooser';

/** GridPlaneDto.planeName of the Filter Multi lookup (gridDto.planes[0]). */
export const GRID_PLANE_FILTER_MULTI = 'filterMulti';

/** Returns the open lookup grid gridDto.planes[0] if its GridPlaneDto.planeName is planeName, or undefined. */
export function gridLookup(gridDto: GridDto, planeName: string): GridDto | undefined {
  const lookupPlane = gridDto.planes?.[GRID_PLANE_INDEX_LOOKUP];
  return lookupPlane?.planeName === planeName ? lookupPlane.grids?.[0] : undefined;
}

/** One row of a multi select lookup (see gridLoadLookupMulti): rowKey identifies it, text is shown, value is sorted by. */
export interface GridLookupMultiRow {
  rowKey: string;
  text: string;
  value: unknown;
}

/**
 * Returns the rowKeys selected in the multi select lookupGridDto (see gridLoadLookupMulti): GridStateDto.context.selectedRowKeys (the selection over all pages)
 * updated with the checkboxes of the page sent back (GridStateDto.selectedMultis by GridStateDto.rowKeys).
 */
export function gridLookupMultiSelected(lookupGridDto: GridDto): Set<string> {
  const selectedRowKeys = lookupGridDto.state?.context?.selectedRowKeys;
  const result = new Set(Array.isArray(selectedRowKeys) ? selectedRowKeys.filter((rowKey): rowKey is string => typeof rowKey === 'string') : []);
  const selectedMultis = lookupGridDto.state?.selectedMultis;
  if (selectedMultis !== undefined) {
    (lookupGridDto.state?.rowKeys ?? []).forEach((rowKey, rowIndex) => (selectedMultis[rowIndex] === true ? result.add(rowKey) : result.delete(rowKey)));
  }
  return result;
}

/** Returns the Column Chooser's rows: one per column of allColumns (rowKey columnName). */
function gridColumnChooserRows(allColumns: GridConfigColumnDto[]): GridLookupMultiRow[] {
  return gridColumns(allColumns).map((column) => {
    const text = column.text ?? titleCase(column.columnName) ?? '';
    return { rowKey: column.columnName ?? '', text, value: text };
  });
}

/** If the Column Chooser lookup (gridDto.planes[0]) sent GridCommandEnum.Ok, sets gridDto.state.columnNames to its selected columns (in allColumns order). */
export function gridColumnChooserOk(gridDto: GridDto, allColumns: GridConfigColumnDto[]): void {
  const lookupGridDto = gridLookup(gridDto, GRID_PLANE_COLUMN_CHOOSER);
  if (lookupGridDto?.command?.commandEnum === GridCommandEnum.Ok) {
    const selected = gridLookupMultiSelected(lookupGridDto);
    const columnNames = gridColumnChooserRows(allColumns)
      .map((lookupRow) => lookupRow.rowKey)
      .filter((columnName) => selected.has(columnName));
    gridDto.state = { ...gridDto.state, columnNames };
  }
}

/**
 * Returns the Column Chooser lookup plane (set it with gridLookupSet, or send it as GridPatchEnum.Lookup) if the incoming GridCommandEnum.ColumnChooser opened it, or if it is open
 * (incoming planes[0].planeName is GRID_PLANE_COLUMN_CHOOSER) and didn't send Ok. Otherwise undefined.
 * A column is selected initially if it is in GridStateDto.columnNames (all columns if columnNames is undefined). Its Ok button is handled by gridColumnChooserOk.
 */
export function gridColumnChooserLoad(incomingGridDto: GridDto, allColumns: GridConfigColumnDto[]): GridPlaneDto | undefined {
  const isOpening = incomingGridDto.command?.commandEnum === GridCommandEnum.ColumnChooser;
  const lookupGridDto = isOpening ? undefined : gridLookup(incomingGridDto, GRID_PLANE_COLUMN_CHOOSER);
  if (!isOpening && (lookupGridDto === undefined || lookupGridDto.command?.commandEnum === GridCommandEnum.Ok)) {
    return undefined;
  }
  const lookupRows = gridColumnChooserRows(allColumns);
  const columnNames = incomingGridDto.state?.columnNames;
  const selectedInitial = new Set(lookupRows.map((lookupRow) => lookupRow.rowKey).filter((columnName) => columnNames === undefined || columnNames.includes(columnName)));
  return {
    planeName: GRID_PLANE_COLUMN_CHOOSER,
    grids: [gridLoadLookupMulti('Column Chooser', 'columnChooser', 'Column Name', GridConfigTypeEnum.Text, lookupRows, selectedInitial, lookupGridDto)],
  };
}

/** Returns the rendered column (see gridColumns) named columnName, or undefined (columnName comes back from the client). */
function gridFilterMultiColumn(allColumns: GridConfigColumnDto[], state: GridStateDto | undefined, columnName: unknown): GridConfigColumnDto | undefined {
  return typeof columnName === 'string' ? gridColumns(allColumns, state).find((column) => column.columnName === columnName) : undefined;
}

/** Returns the Filter Multi's rows: the distinct, not empty cell texts (gridCellText, so GridConfigColumnDto.valueToText) of column in rows (rowKey is the text), sorted by value. */
function gridFilterMultiRows<T extends object>(rows: T[], column: GridConfigColumnDto): GridLookupMultiRow[] {
  const result = new Map<string, GridLookupMultiRow>();
  for (const row of rows) {
    const value = gridRowValue(row, column);
    const text = gridCellText(value, column);
    if (text !== '' && !result.has(text)) {
      result.set(text, { rowKey: text, text, value });
    }
  }
  return [...result.values()].sort((a, b) => gridFspCompare(a.value, b.value, column.typeEnum, 1));
}

/**
 * If the Filter Multi lookup (gridDto.planes[0]) sent GridCommandEnum.Ok, sets gridDto.state.filterMultis of its column to the selected texts
 * (in gridFilterMultiRows order; the entry is removed if all texts of rows are selected) and goes back to the first page, with no row selected.
 */
export function gridFilterMultiOk<T extends object>(gridDto: GridDto, allColumns: GridConfigColumnDto[], rows: T[]): void {
  const lookupGridDto = gridLookup(gridDto, GRID_PLANE_FILTER_MULTI);
  if (lookupGridDto?.command?.commandEnum !== GridCommandEnum.Ok) {
    return;
  }
  const column = gridFilterMultiColumn(allColumns, gridDto.state, lookupGridDto.state?.context?.columnName);
  if (column?.columnName === undefined) {
    return;
  }
  const selected = gridLookupMultiSelected(lookupGridDto);
  const lookupRows = gridFilterMultiRows(rows, column);
  const filterMultis = { ...gridDto.state?.filterMultis };
  if (lookupRows.every((lookupRow) => selected.has(lookupRow.rowKey))) {
    delete filterMultis[column.columnName];
  } else {
    filterMultis[column.columnName] = { texts: lookupRows.filter((lookupRow) => selected.has(lookupRow.rowKey)).map((lookupRow) => lookupRow.text) };
  }
  gridDto.state = {
    ...gridDto.state,
    filterMultis: Object.keys(filterMultis).length > 0 ? filterMultis : undefined,
    pageIndex: 0,
    selectedRowIndex: undefined,
    selectedColumnName: undefined,
    selectedMultis: undefined,
  };
}

/**
 * Returns the Filter Multi lookup plane (set it with gridLookupSet, or send it as GridPatchEnum.Lookup) if the incoming GridCommandEnum.FilterMulti opened it
 * (for command.columnName), or if it is open (incoming planes[0].planeName is GRID_PLANE_FILTER_MULTI; its column is GridStateDto.context.columnName) and didn't send Ok.
 * Otherwise (or if the column isn't rendered) undefined. Its rows are the distinct cell texts of the column in rows (see gridFilterMultiRows); a text is selected
 * initially if it is in GridStateDto.filterMultis of the column (all texts if there is no entry). Its Ok button is handled by gridFilterMultiOk.
 */
export function gridFilterMultiLoad<T extends object>(incomingGridDto: GridDto, allColumns: GridConfigColumnDto[], rows: T[]): GridPlaneDto | undefined {
  const isOpening = incomingGridDto.command?.commandEnum === GridCommandEnum.FilterMulti;
  const lookupGridDto = isOpening ? undefined : gridLookup(incomingGridDto, GRID_PLANE_FILTER_MULTI);
  if (!isOpening && (lookupGridDto === undefined || lookupGridDto.command?.commandEnum === GridCommandEnum.Ok)) {
    return undefined;
  }
  const columnName = isOpening ? incomingGridDto.command?.columnName : lookupGridDto?.state?.context?.columnName;
  const column = gridFilterMultiColumn(allColumns, incomingGridDto.state, columnName);
  if (column?.columnName === undefined) {
    return undefined;
  }
  const lookupRows = gridFilterMultiRows(rows, column);
  const texts = incomingGridDto.state?.filterMultis?.[column.columnName]?.texts;
  const selectedInitial = new Set(Array.isArray(texts) ? texts : lookupRows.map((lookupRow) => lookupRow.rowKey));
  return {
    planeName: GRID_PLANE_FILTER_MULTI,
    grids: [
      gridLoadLookupMulti('Filter Multi', 'filterMulti', column.text ?? titleCase(column.columnName) ?? '', column.typeEnum, lookupRows, selectedInitial, lookupGridDto, {
        columnName: column.columnName,
      }),
    ],
  };
}

/**
 * Returns a multi select lookup GridDto rendered by gridRender (title; a single column columnName with header columnText, sorted by GridLookupMultiRow.value as typeEnum) with one row
 * per lookupRows entry, filtered, sorted and paged (gridFsp) by its own state, plus Ok and Cancel buttons. Used by the Column Chooser (see gridColumnChooserLoad)
 * and the Filter Multi (see gridFilterMultiLoad). Without lookupGridDto (just opened) the rows of selectedInitial are selected; otherwise the selection of the
 * open lookupGridDto is kept (see gridLookupMultiSelected) and its Sort is applied. context is merged into GridStateDto.context.
 */
export function gridLoadLookupMulti(
  title: string,
  columnName: string,
  columnText: string,
  typeEnum: GridConfigTypeEnum | undefined,
  lookupRows: GridLookupMultiRow[],
  selectedInitial: Set<string>,
  lookupGridDto: GridDto | undefined,
  context?: Record<string, unknown>,
): GridDto {
  const selected = lookupGridDto !== undefined ? gridLookupMultiSelected(lookupGridDto) : selectedInitial;

  const lookupState: GridDto = { state: lookupGridDto?.state, command: lookupGridDto?.command };
  gridCommandSort(lookupState);

  // Filter-Sort-Page: pageRows holds only the rows of the current page.
  const columns: GridConfigColumnDto[] = [
    { columnName, text: columnText, typeEnum: GridConfigTypeEnum.Text, columnNameSort: 'value', isReadOnly: true },
    { columnName: 'value', typeEnum, isHide: true },
  ];
  const { rows: pageRows, state: fspState } = gridFsp(
    lookupRows.map((lookupRow) => ({ rowKey: lookupRow.rowKey, [columnName]: lookupRow.text, value: lookupRow.value })),
    columns,
    lookupState.state,
  );

  const config: GridConfigDto = {
    title,
    rowToKey: (row) => (row as { rowKey: string }).rowKey,
    isDeleteHide: true,
    isSelectMulti: true,
    isToolbarHide: true,
    footerControls: [
      { text: 'Ok', controlEnum: GridControlEnum.ButtonOk },
      { text: 'Cancel', controlEnum: GridControlEnum.ButtonCancel },
    ],
  };
  const state: GridStateDto = { ...fspState, context: { ...lookupState.state?.context, ...context, selectedRowKeys: [...selected] } };
  // Without the command, which is transient.
  return gridRender({ state: lookupState.state }, pageRows, gridColumns(columns), state, selected, config);
}
