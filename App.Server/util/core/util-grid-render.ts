import { GRID_COLUMN_NAME, GRID_COLUMN_VALUE, GridCellDto, GridCellEnum,GridCommandEnum, GridCustomDto, GridCustomEnum, GridDto, GridLayoutEnum, GridRowDto, GridStateDto } from '../../dto/shared/grid-dto.js';
import { GridConfigColumnDto, GridConfigDto, GridConfigTypeEnum } from '../../dto/grid-config-dto.js';
import { DbDto } from '../../dto/db/db-dto.js';
import { gridBarRow, gridCellText, gridFindRow, gridFspCompare, gridFspFilterMatch, gridHeaderCell, gridRowValue, gridTables } from './util-grid.js';
import { titleCase } from './util-main.js';

// Render of the generic data grid (gridDataLoad of util-grid-data.ts): turns the already loaded, filtered and paged documents into the GridDto tables.
// Every rowKey is the document's _id (ObjectId hex), since name is editable or not sent to App.Web.

/** Order in which GridCommandEnum.ButtonLayoutClick cycles through the layouts. */
const GRID_LAYOUTS: GridLayoutEnum[] = [GridLayoutEnum.Table, GridLayoutEnum.Stack, GridLayoutEnum.Form];

/** Returns layoutEnum, or GridLayoutEnum.Table if it is undefined, None or unknown. */
function gridLayout(layoutEnum: GridLayoutEnum | undefined): GridLayoutEnum {
  return layoutEnum !== undefined && GRID_LAYOUTS.includes(layoutEnum) ? layoutEnum : GridLayoutEnum.Table;
}

/**
 * Returns gridDto rendered with dtos (the rows of the current page) and the rendered columns, by gridRenderLayoutTable, gridRenderLayoutStack or
 * gridRenderLayoutForm according to layoutEnum. layoutEnum is gridDto.state.layoutEnum (initially config.layoutEnum, default Table), switched to the
 * next GRID_LAYOUTS entry on GridCommandEnum.ButtonLayoutClick.
 * Its state is gridDto.state merged with state (e.g. the one of gridFsp), the rowKeys, the multi selection and layoutEnum,
 * its setting config.setting merged over { isSelectMultiPatch: true }.
 */
export function gridRender<T extends DbDto>(
  gridDto: GridDto,
  dtos: T[],
  columns: GridConfigColumnDto[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
): GridDto {
  let layoutEnum = gridLayout(gridDto.state?.layoutEnum ?? config.layoutEnum);
  if (gridDto.command?.commandEnum === GridCommandEnum.ButtonLayoutClick) {
    layoutEnum = GRID_LAYOUTS[(GRID_LAYOUTS.indexOf(layoutEnum) + 1) % GRID_LAYOUTS.length];
  }
  const gridDtoLayout: GridDto = { ...gridDto, state: { ...gridDto.state, layoutEnum } };
  switch (layoutEnum) {
    case GridLayoutEnum.Stack:
      return gridRenderLayoutStack(gridDtoLayout, dtos, columns, state, selectedMultiRowKeys, config);
    case GridLayoutEnum.Form:
      return gridRenderLayoutForm(gridDtoLayout, dtos, state, selectedMultiRowKeys, config);
    default:
      return gridRenderLayoutTable(gridDtoLayout, dtos, columns, state, selectedMultiRowKeys, config);
  }
}

/**
 * Table layout of gridRender: toolbar (gridRenderToolbarRow), header, find row, one row per document (every column editable, config.rowButtons and a Delete button) and the
 * bar (New, Save, Reload, pager).
 */
export function gridRenderLayoutTable<T extends DbDto>(
  gridDto: GridDto,
  dtos: T[],
  columns: GridConfigColumnDto[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
): GridDto {
  const headerRow: GridRowDto = {
    cells: [
      ...columns.map((column) => gridHeaderCell(column.columnName, gridDto.state?.sort, column.text)),
      { cellEnum: GridCellEnum.Header, text: 'Command' },
    ],
  };
  const rows: GridRowDto[] = dtos.map((dto, rowIndex) => ({
    cells: [
      ...columns.map(
        (column, columnIndex): GridCellDto => ({
          cellEnum: GridCellEnum.Edit,
          text: gridCellText(gridRowValue(dto, column), column),
          rowIndex,
          columnName: column.columnName,
          isSelectMulti: columnIndex === 0 ? true : undefined,
        }),
      ),
      {
        cellEnum: GridCellEnum.Custom,
        customs: gridRenderRowButtons(config, rowIndex),
        rowIndex,
      },
    ],
  }));
  const findRow = gridFindRow([...columns.map((column) => column.columnName), undefined]);
  return gridRenderResult(gridDto, dtos, state, selectedMultiRowKeys, config, [headerRow, findRow, ...rows]);
}

/**
 * Stack layout of gridRender: toolbar (gridRenderToolbarRow), a header row "Column Name" (GRID_COLUMN_NAME) and "Value" (GRID_COLUMN_VALUE), both without
 * Filter Multi, and their find row: Column Name sorts and filters the column rows by column text (gridRenderStackColumns), Value sorts and filters each
 * document's column rows by its value (gridRenderStackValueColumns); one sort at a time (GridStateDto.stackSort). Then per shown column one row with its header cell (gridHeaderCell, sort and Filter Multi like in
 * the table layout) left and its Search cell right, then per document one row per column with a label cell (the column's text) and its editable value cell
 * (the first label with the multi select checkbox), followed by a row with its row buttons (config.rowButtons, Delete), and the bar (New, Save, Reload, pager).
 * Every document cell carries the document's rowIndex (and its columnName), so a click selects the row and column like in the table layout.
 */
export function gridRenderLayoutStack<T extends DbDto>(
  gridDto: GridDto,
  dtos: T[],
  columns: GridConfigColumnDto[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
): GridDto {
  const stackSort = gridDto.state?.stackSort;
  const filters = gridDto.state?.filters;
  const stackHeaderRow: GridRowDto = {
    cells: [
      { ...gridHeaderCell(GRID_COLUMN_NAME, stackSort, 'Column Name'), isFilterMultiHide: true },
      { ...gridHeaderCell(GRID_COLUMN_VALUE, stackSort, 'Value'), isFilterMultiHide: true },
    ],
  };
  const stackFindRow = gridFindRow([GRID_COLUMN_NAME, GRID_COLUMN_VALUE]);
  const stackColumns = gridRenderStackColumns(columns, filters?.[GRID_COLUMN_NAME], stackSort?.columnName === GRID_COLUMN_NAME ? stackSort.isSortAsc : undefined);
  const headerRows: GridRowDto[] = stackColumns.map((column) => ({
    cells: [
      gridHeaderCell(column.columnName, gridDto.state?.sort, column.text),
      { cellEnum: GridCellEnum.Search, columnName: column.columnName, placeHolder: 'Search' },
    ],
  }));
  const rows: GridRowDto[] = dtos.flatMap((dto, rowIndex) => {
    const dtoColumns = gridRenderStackValueColumns(dto, stackColumns, filters?.[GRID_COLUMN_VALUE], stackSort?.columnName === GRID_COLUMN_VALUE ? stackSort.isSortAsc : undefined);
    return [
    ...dtoColumns.map(
      (column, columnIndex): GridRowDto => ({
        cells: [
          {
            cellEnum: GridCellEnum.Label,
            text: gridRenderColumnText(column),
            rowIndex,
            columnName: column.columnName,
            isSelectMulti: columnIndex === 0 ? true : undefined,
          },
          {
            cellEnum: GridCellEnum.Edit,
            text: gridCellText(gridRowValue(dto, column), column),
            rowIndex,
            columnName: column.columnName,
          },
        ],
      }),
    ),
    {
      cells: [
        // Multi select checkbox here if the Column Name or Value filter hides every column of the document.
        { cellEnum: GridCellEnum.Label, text: 'Command', rowIndex, isSelectMulti: dtoColumns.length === 0 ? true : undefined },
        {
          cellEnum: GridCellEnum.Custom,
          customs: gridRenderRowButtons(config, rowIndex),
          rowIndex,
        },
      ],
    },
    ];
  });
  return gridRenderResult(gridDto, dtos, state, selectedMultiRowKeys, config, [stackHeaderRow, stackFindRow, ...headerRows, ...rows]);
}

/**
 * Columns of one document in the Stack layout: those of stackColumns whose value matches filter (gridFspFilterMatch, like a Search cell of the column; all if
 * empty), sorted by value (gridFspCompare, missing values last) if isSortAsc is set (true ascending, false descending), else in the stackColumns order.
 */
function gridRenderStackValueColumns(dto: object, stackColumns: GridConfigColumnDto[], filter: string | undefined, isSortAsc: boolean | undefined): GridConfigColumnDto[] {
  const filterText = typeof filter === 'string' ? filter.trim() : '';
  const result = filterText === '' ? stackColumns : stackColumns.filter((column) => gridFspFilterMatch(gridRowValue(dto, column), filterText, column));
  if (isSortAsc === undefined) {
    return result;
  }
  const direction = isSortAsc ? 1 : -1;
  // Columns differ in type: compared as numbers only if both are Number columns, otherwise by cell text (an empty text counts as missing).
  const sortValue = (column: GridConfigColumnDto, isNumber: boolean): unknown => {
    const value = gridRowValue(dto, column);
    return isNumber ? value : gridCellText(value, column) || undefined;
  };
  return [...result].sort((a, b) => {
    const isNumber = a.typeEnum === GridConfigTypeEnum.Number && b.typeEnum === GridConfigTypeEnum.Number;
    return gridFspCompare(sortValue(a, isNumber), sortValue(b, isNumber), isNumber ? GridConfigTypeEnum.Number : undefined, direction);
  });
}

/** Label text of a column: GridConfigColumnDto.text, else its columnName in title case. */
function gridRenderColumnText(column: GridConfigColumnDto): string {
  return column.text ?? titleCase(column.columnName) ?? '';
}

/**
 * Columns of the Stack layout: those whose text (gridRenderColumnText) contains filter (trimmed, case-insensitive; all if empty), sorted by text if
 * isSortAsc is set (true ascending, false descending), else in the given order.
 */
function gridRenderStackColumns(columns: GridConfigColumnDto[], filter: string | undefined, isSortAsc: boolean | undefined): GridConfigColumnDto[] {
  const filterText = typeof filter === 'string' ? filter.trim().toLowerCase() : '';
  const result = columns.filter((column) => gridRenderColumnText(column).toLowerCase().includes(filterText));
  if (isSortAsc === undefined) {
    return result;
  }
  const direction = isSortAsc ? 1 : -1;
  return [...result].sort((a, b) => gridRenderColumnText(a).localeCompare(gridRenderColumnText(b), undefined, { numeric: true, sensitivity: 'base' }) * direction);
}

/** Form layout of gridRender: for now only the toolbar (gridRenderToolbarRow), no data rows and no bar. */
export function gridRenderLayoutForm<T extends DbDto>(
  gridDto: GridDto,
  dtos: T[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
): GridDto {
  return gridRenderResult(gridDto, dtos, state, selectedMultiRowKeys, config, [], []);
}

/** Row buttons of a document: config.rowButtons, then Delete. */
function gridRenderRowButtons(config: GridConfigDto, rowIndex: number): GridCustomDto[] {
  return [
    ...(config.rowButtons ?? []).map((button): GridCustomDto => ({ text: button.text, name: button.name, customEnum: GridCustomEnum.Button, rowIndex })),
    { text: 'Delete', name: 'Delete', customEnum: GridCustomEnum.Button, rowIndex },
  ];
}

/** Toolbar text of the Layout button per GridLayoutEnum. */
const GRID_LAYOUT_TEXTS: Record<GridLayoutEnum, string> = {
  [GridLayoutEnum.None]: 'Layout Table',
  [GridLayoutEnum.Table]: 'Layout Table',
  [GridLayoutEnum.Stack]: 'Layout Stack',
  [GridLayoutEnum.Form]: 'Layout Form',
};

/**
 * Toolbar of gridRender: Column Chooser if config.isColumnChooser, multi select Delete (enabled if a row of the page is multi selected), and last the
 * Layout button ("Layout Table", "Layout Stack" or "Layout Form" by layoutEnum) sending GridCommandEnum.ButtonLayoutClick.
 */
function gridRenderToolbarRow(config: GridConfigDto, isSelectedMulti: boolean[], layoutEnum: GridLayoutEnum): GridRowDto {
  return {
    cells: [
      {
        cellEnum: GridCellEnum.Custom,
        customs: [
          ...(config.isColumnChooser ? [{ text: 'Column Chooser', name: 'ColumnChooser', customEnum: GridCustomEnum.ColumnChooser } satisfies GridCustomDto] : []),
          {
            text: 'Delete',
            name: 'DeleteMulti',
            customEnum: GridCustomEnum.Button,
            isDisabled: !isSelectedMulti.some((isSelected) => isSelected),
          },
          { text: GRID_LAYOUT_TEXTS[layoutEnum], name: 'ButtonLayout', customEnum: GridCustomEnum.ButtonLayout } satisfies GridCustomDto,
        ],
      },
    ],
  };
}

/**
 * Returns gridDto with the toolbar, dataRows and barRows (default the gridBarRow) as tables, and the state (rowKeys, multi selection, layoutEnum) and
 * setting shared by all layouts.
 */
function gridRenderResult<T extends DbDto>(
  gridDto: GridDto,
  dtos: T[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
  dataRows: GridRowDto[],
  barRows: GridRowDto[] = [gridBarRow()],
): GridDto {
  const layoutEnum = gridLayout(gridDto.state?.layoutEnum);
  const rowKeys: string[] = dtos.map((dto) => dto._id?.toHexString() ?? '');
  const isSelectedMulti = rowKeys.map((rowKey) => selectedMultiRowKeys.has(rowKey));
  return {
    ...gridDto,
    title: `${config.title} (Render ${new Date().toTimeString().slice(0, 8)})`,
    tables: gridTables([gridRenderToolbarRow(config, isSelectedMulti, layoutEnum)], dataRows, barRows),
    state: { ...gridDto.state, ...state, rowKeys, isSelectedMulti, layoutEnum },
    setting: { isSelectMultiPatch: true, ...config.setting },
  };
}
