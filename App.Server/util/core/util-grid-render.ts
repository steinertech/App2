import { GridCellDto, GridCellEnum, GridCommandEnum, GridControlDto, GridControlEnum, GridDto, GridLayoutEnum, GridPatchEnum, GridPlaneDto, GridRowDto, GridSortDto, GridStateDto } from '../../dto/shared/grid-dto.js';
import { GridConfigColumnDto, GridConfigDto } from '../../dto/grid-config-dto.js';
import { DbDto } from '../../dto/db/db-dto.js';
import { GRID_LOAD_TIME_PLACEHOLDER, gridNavigatorRow, gridCellEditable, gridCellText, gridFindRow, gridFspCompare, gridHeaderCell, gridRowValue, gridTables } from './util-grid.js';
import { titleCase } from './util-main.js';

// Render of a data grid (e.g. the generic one, gridDataLoad of util-grid-data.ts): turns the already loaded, filtered and paged rows (documents or any other DTO) into the GridDto tables.
// A cell is read-only text if its column has GridConfigColumnDto.isReadOnly, otherwise a text box, or a dropdown if its column has GridConfigColumnDto.rowToOptions (gridCellEditable).
// Every rowKey is GridConfigDto.rowToKey of the row, by default the document's _id (ObjectId hex), since name is editable or not sent to App.Web.

/** Order in which GridCommandEnum.Layout cycles through the layouts. */
const GRID_LAYOUTS: GridLayoutEnum[] = [GridLayoutEnum.Table, GridLayoutEnum.Stack, GridLayoutEnum.Form];

/** Returns layoutEnum, or GridLayoutEnum.Table if it is undefined, None or unknown. */
function gridLayout(layoutEnum: GridLayoutEnum | undefined): GridLayoutEnum {
  return layoutEnum !== undefined && GRID_LAYOUTS.includes(layoutEnum) ? layoutEnum : GridLayoutEnum.Table;
}

/**
 * Returns gridDto rendered with dtos (the rows of the current page) and the rendered columns, by gridRenderLayoutTable, gridRenderLayoutStack or
 * gridRenderLayoutForm according to layoutEnum. layoutEnum is gridDto.state.layoutEnum (initially config.layoutEnum, default Table), switched to the
 * next GRID_LAYOUTS entry on GridCommandEnum.Layout.
 * Its state is gridDto.state merged with state (e.g. the one of gridFsp), the rowKeys, the multi selection and layoutEnum,
 * its setting config.setting merged over { isSelectMultiPatch: true } (not set if config.isDeleteHide, which leaves out the Delete buttons and, unless config.isSelectMulti, the multi select checkboxes).
 */
export function gridRender<T extends object>(
  gridDto: GridDto,
  dtos: T[],
  columns: GridConfigColumnDto[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
): GridDto {
  let layoutEnum = gridLayout(gridDto.state?.layoutEnum ?? config.layoutEnum);
  if (gridDto.command?.commandEnum === GridCommandEnum.Layout) {
    layoutEnum = GRID_LAYOUTS[(GRID_LAYOUTS.indexOf(layoutEnum) + 1) % GRID_LAYOUTS.length];
  }
  const gridDtoLayout: GridDto = { ...gridDto, state: { ...gridDto.state, layoutEnum } };
  switch (layoutEnum) {
    case GridLayoutEnum.Stack:
      return gridRenderLayoutStack(gridDtoLayout, dtos, columns, state, selectedMultiRowKeys, config);
    case GridLayoutEnum.Form:
      return gridRenderLayoutForm(gridDtoLayout, dtos, columns, state, selectedMultiRowKeys, config);
    default:
      return gridRenderLayoutTable(gridDtoLayout, dtos, columns, state, selectedMultiRowKeys, config);
  }
}

/**
 * Table layout of gridRender: toolbar (gridRenderToolbarRow), header, find row, one row per document (every column editable unless isReadOnly, and a Command column with its row buttons
 * (gridRenderRowButtons), left out if there are none) and the navigator (New, Save, Reload, pager). No find row and a header without sort and filter if config.isFilterSortHide.
 */
export function gridRenderLayoutTable<T extends object>(
  gridDto: GridDto,
  dtos: T[],
  columns: GridConfigColumnDto[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
): GridDto {
  const isCommand = gridIsRowButtons(config);
  const headerRow: GridRowDto = {
    cells: [
      ...columns.map((column) =>
        config.isFilterSortHide ? gridHeaderCell(undefined, undefined, gridColumnText(column)) : gridHeaderCell(column.columnName, gridDto.state?.sort, column.text),
      ),
      ...(isCommand ? [{ cellEnum: GridCellEnum.Header, text: 'Command' }] : []),
    ],
  };
  const rows: GridRowDto[] = dtos.map((dto, rowIndex) => ({
    cells: [
      ...columns.map(
        (column, columnIndex): GridCellDto => ({
          ...gridCellEditable(dto, column),
          text: gridCellText(gridRowValue(dto, column), column),
          rowIndex,
          columnName: column.columnName,
          isSelectMulti: columnIndex === 0 && gridIsSelectMulti(config) ? true : undefined,
        }),
      ),
      ...(isCommand ? [{ cellEnum: GridCellEnum.Control, controls: gridRenderRowButtons(dto, config, rowIndex), rowIndex }] : []),
    ],
  }));
  const findRows = config.isFilterSortHide ? [] : [gridFindRow([...columns.map((column) => column.columnName), ...(isCommand ? [undefined] : [])])];
  return gridRenderResult(gridDto, dtos, state, selectedMultiRowKeys, config, [headerRow, ...findRows, ...rows]);
}

/**
 * Stack layout of gridRender: toolbar (gridRenderToolbarRow), stackbar (gridRenderStackbarRows), then per document one row per column with a label cell (the column's text) and its editable value cell
 * (the first label with the multi select checkbox), followed by a row with its row buttons (gridRenderRowButtons, left out if there are none), and the navigator (New, Save, Reload, pager).
 * The stackbar filters and sorts the column/value rows of each document (gridStackFilterSort), not the documents; a document without a matching row keeps its
 * row buttons (and gets the checkbox there). There are no header and Search cells per column, so the documents are filtered and sorted only by what was set in another layout.
 * Every document cell carries the document's rowIndex (and its columnName), so a click selects the row and column like in the table layout.
 * No stackbar if config.isFilterSortHide.
 */
export function gridRenderLayoutStack<T extends object>(
  gridDto: GridDto,
  dtos: T[],
  columns: GridConfigColumnDto[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
): GridDto {
  const dtoColumns = dtos.map((dto) => gridStackFilterSort(columns, gridDto.state, dto));
  const isCommand = gridIsRowButtons(config);
  const rows: GridRowDto[] = dtos.flatMap((dto, rowIndex) => [
    ...dtoColumns[rowIndex].map(
      (column, columnIndex): GridRowDto => ({
        cells: [
          {
            cellEnum: GridCellEnum.Label,
            text: gridColumnText(column),
            rowIndex,
            columnName: column.columnName,
            isSelectMulti: columnIndex === 0 && gridIsSelectMulti(config) ? true : undefined,
          },
          {
            ...gridCellEditable(dto, column),
            text: gridCellText(gridRowValue(dto, column), column),
            rowIndex,
            columnName: column.columnName,
          },
        ],
      }),
    ),
    ...(isCommand
      ? [
          {
            cells: [
              { cellEnum: GridCellEnum.Label, text: 'Command', rowIndex, isSelectMulti: dtoColumns[rowIndex].length === 0 && gridIsSelectMulti(config) ? true : undefined },
              { cellEnum: GridCellEnum.Control, controls: gridRenderRowButtons(dto, config, rowIndex), rowIndex },
            ],
          },
        ]
      : []),
  ]);

  // Selected column: cleared if the stackbar hides it in the selected document.
  const { selectedRowIndex } = { ...gridDto.state, ...state };
  const selectedColumns = selectedRowIndex !== undefined ? dtoColumns[selectedRowIndex] : undefined;
  const isSelectedColumn = selectedColumns === undefined || selectedColumns.some((column) => column.columnName === gridDto.state?.selectedColumnName);
  const stateStack: GridStateDto = isSelectedColumn ? state : { ...state, selectedColumnName: undefined };

  const stackbarRows = config.isFilterSortHide ? [] : gridRenderStackbarRows(gridDto.state?.sortStack);
  return gridRenderResult(gridDto, dtos, stateStack, selectedMultiRowKeys, config, [...stackbarRows, ...rows]);
}

/** Column name as displayed by App.Web (see gridHeaderCell). */
function gridColumnText(column: GridConfigColumnDto): string {
  return column.text ?? titleCase(column.columnName) ?? '';
}

/**
 * Returns columns filtered by GridStateDto.filterStacks and sorted by GridStateDto.sortStack, both on the text displayed: the column name (gridColumnText) and
 * the value of dto (gridCellText). Filters are case-insensitive partial matches and must all match. Empty values never match a value filter and come last when
 * sorted by value; equal texts keep their original order.
 */
function gridStackFilterSort(columns: GridConfigColumnDto[], state: GridStateDto | undefined, dto: object): GridConfigColumnDto[] {
  const columnText = (column: GridConfigColumnDto): string => gridColumnText(column);
  const valueText = (column: GridConfigColumnDto): string => gridCellText(gridRowValue(dto, column), column);

  let result = columns;
  const filter = (columnName: string, text: (column: GridConfigColumnDto) => string): void => {
    // State comes back from the client.
    const value: unknown = state?.filterStacks?.[columnName];
    const filterText = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (filterText !== '') {
      result = result.filter((column) => text(column).toLowerCase().includes(filterText));
    }
  };
  filter(GRID_STACKBAR_PROPERTY, columnText);
  filter(GRID_STACKBAR_VALUE, valueText);

  const sortColumnName = state?.sortStack?.columnName;
  const sortText = sortColumnName === GRID_STACKBAR_PROPERTY ? columnText : sortColumnName === GRID_STACKBAR_VALUE ? valueText : undefined;
  if (sortText !== undefined) {
    const direction = state?.sortStack?.isSortAsc === false ? -1 : 1;
    // An empty text is a missing value for gridFspCompare (last in both directions).
    const sortValue = (column: GridConfigColumnDto): string | undefined => sortText(column) || undefined;
    result = [...result].sort((a, b) => gridFspCompare(sortValue(a), sortValue(b), undefined, direction));
  }
  return result;
}

/**
 * Form layout of gridRender: toolbar (gridRenderToolbarRow), the header row (config.formHeaders, if set), then per document two rows per form row (config.formRows, default one
 * per column), the label cells of its columns (the column's text) and below them their editable value cells, and the navigator (New, Save, Reload, pager). Every cell carries the document's rowIndex and its columnName, so a click selects the row and column like in the table layout.
 */
export function gridRenderLayoutForm<T extends object>(
  gridDto: GridDto,
  dtos: T[],
  columns: GridConfigColumnDto[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
): GridDto {
  const formRows = config.formRows ?? columns.map((column) => [column]);
  // No columnName on the header cells: clicking them doesn't sort and they have no filter button.
  const headerRows: GridRowDto[] = config.formHeaders !== undefined ? [{ cells: config.formHeaders.map((text) => gridHeaderCell(undefined, undefined, text)) }] : [];
  const rows = dtos.flatMap((dto, rowIndex) =>
    gridRenderFormRows(formRows, (column) => ({ ...gridCellEditable(dto, column), text: gridCellText(gridRowValue(dto, column), column) }), { rowIndex }),
  );
  return gridRenderResult(gridDto, dtos, state, selectedMultiRowKeys, config, [...headerRows, ...rows]);
}

/** Rows of one document in the form layout: per form row its label cells, then its value cells (valueCell); every cell also gets cell (e.g. the document's rowIndex), its columnName and columnSpan. The value cell covers the further rows of rowSpan. */
function gridRenderFormRows(formRows: GridConfigColumnDto[][], valueCell: (column: GridConfigColumnDto) => GridCellDto, cell: GridCellDto): GridRowDto[] {
  return formRows.flatMap((formRow): GridRowDto[] => [
    { cells: formRow.map((column) => ({ cellEnum: GridCellEnum.Label, text: gridColumnText(column), columnName: column.columnName, columnSpan: column.columnSpan, ...cell })) },
    // Two table rows (label and value) per form row, the first label excluded.
    { cells: formRow.map((column) => ({ ...valueCell(column), columnName: column.columnName, columnSpan: column.columnSpan, rowSpan: column.rowSpan !== undefined ? column.rowSpan * 2 - 1 : undefined, ...cell })) },
  ]);
}

/**
 * Rows of one new, empty document (gridDataNew) in layoutEnum, like those of a document but without checkbox and row buttons: one row (table), one label and value row per
 * column (stack, not filtered or sorted by the stackbar) or gridRenderFormRows (form; formRows defaults to one form row per column). Every cell also gets cell and its columnName.
 */
export function gridRenderNewRows(
  layoutEnum: GridLayoutEnum | undefined,
  columns: GridConfigColumnDto[],
  formRows: GridConfigColumnDto[][] | undefined,
  valueCell: (column: GridConfigColumnDto) => GridCellDto,
  cell: GridCellDto,
): GridRowDto[] {
  switch (gridLayout(layoutEnum)) {
    case GridLayoutEnum.Stack:
      return columns.map((column) => ({
        cells: [
          { cellEnum: GridCellEnum.Label, text: gridColumnText(column), columnName: column.columnName, ...cell },
          { ...valueCell(column), columnName: column.columnName, ...cell },
        ],
      }));
    case GridLayoutEnum.Form:
      return gridRenderFormRows(formRows ?? columns.map((column) => [column]), valueCell, cell);
    default:
      return [{ cells: columns.map((column) => ({ ...valueCell(column), columnName: column.columnName, ...cell })) }];
  }
}

/** Whether documents have a multi select checkbox (not rendered by the form layout). */
function gridIsSelectMulti(config: GridConfigDto): boolean {
  return config.isSelectMulti ?? !config.isDeleteHide;
}

/** Whether documents have row buttons (gridRenderRowButtons). */
function gridIsRowButtons(config: GridConfigDto): boolean {
  return !config.isDeleteHide || (config.rowButtons ?? []).length > 0;
}

/** Row buttons of a document: Delete (not if config.isDeleteHide), then config.rowButtons (those whose isVisible, if set, returns true for dto). */
function gridRenderRowButtons(dto: object, config: GridConfigDto, rowIndex: number): GridControlDto[] {
  return [
    ...(config.isDeleteHide ? [] : [{ text: 'Delete', name: 'Delete', controlEnum: GridControlEnum.Button, rowIndex } satisfies GridControlDto]),
    ...(config.rowButtons ?? [])
      .filter((button) => button.isVisible?.(dto) ?? true)
      .map((button): GridControlDto => ({ text: button.text, name: button.name, controlEnum: GridControlEnum.Button, rowIndex })),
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
 * Toolbar of gridRender: Column Chooser if config.isColumnChooser, multi select Delete (enabled if a row of the page is multi selected; not if config.isDeleteHide), the
 * Layout button ("Layout Table", "Layout Stack" or "Layout Form" by layoutEnum) sending GridCommandEnum.Layout, and last config.toolbarControls.
 */
function gridRenderToolbarRow(config: GridConfigDto, selectedMultis: boolean[], layoutEnum: GridLayoutEnum): GridRowDto {
  return {
    cells: [
      {
        cellEnum: GridCellEnum.Control,
        controls: [
          ...(config.isColumnChooser ? [{ text: 'Column Chooser', name: 'ColumnChooser', controlEnum: GridControlEnum.ButtonColumnChooser } satisfies GridControlDto] : []),
          ...(config.isDeleteHide
            ? []
            : [
                {
                  text: 'Delete',
                  name: 'DeleteMulti',
                  controlEnum: GridControlEnum.Button,
                  isDisabled: !selectedMultis.some((isSelected) => isSelected),
                } satisfies GridControlDto,
              ]),
          { text: GRID_LAYOUT_TEXTS[layoutEnum], name: 'Layout', controlEnum: GridControlEnum.ButtonLayout } satisfies GridControlDto,
          ...(config.toolbarControls ?? []),
        ],
      },
    ],
  };
}

/** Column names of the stackbar cells (gridRenderStackbarRows): the displayed column name and the displayed value of a stack layout row (gridStackFilterSort). */
const GRID_STACKBAR_PROPERTY = 'property';
const GRID_STACKBAR_VALUE = 'value';
const GRID_STACKBAR_COLUMN_NAMES = [GRID_STACKBAR_PROPERTY, GRID_STACKBAR_VALUE];

/**
 * Stackbar of gridRenderLayoutStack, the top rows of its data table: a row of HeaderStack cells and a row of SearchStack cells, one per GRID_STACKBAR_COLUMN_NAMES.
 * They have their own state (GridStateDto.sortStack and filterStacks), applied by gridStackFilterSort.
 */
function gridRenderStackbarRows(sortStack: GridSortDto | undefined): GridRowDto[] {
  return [
    { cells: GRID_STACKBAR_COLUMN_NAMES.map((columnName): GridCellDto => ({ ...gridHeaderCell(columnName, sortStack), cellEnum: GridCellEnum.HeaderStack })) },
    { cells: GRID_STACKBAR_COLUMN_NAMES.map((columnName): GridCellDto => ({ cellEnum: GridCellEnum.SearchStack, columnName, placeholder: 'Search' })) },
  ];
}

/** Returns the GridStateDto.rowKeys entry of a row: config.rowToKey(dto) if set, otherwise its _id (ObjectId hex). Throws if it has neither. */
function gridRowKey(dto: object, config: GridConfigDto): string {
  const rowKey = config.rowToKey !== undefined ? config.rowToKey(dto) : (dto as Partial<DbDto>)._id?.toHexString();
  if (rowKey === undefined) {
    throw new Error(`Row without _id needs GridConfigDto.rowToKey (grid ${config.title})!`);
  }
  return rowKey;
}

/** Local time of date with milliseconds, e.g. "22:06:45.001" (load time in GridDto.titleDebug). */
function gridLoadTime(date: Date): string {
  return `${date.toTimeString().slice(0, 8)}.${String(date.getMilliseconds()).padStart(3, '0')}`;
}

/**
 * Returns gridPlaneDto with the current time and label (e.g. "Time 22:06:45.001 Load") in GridDto.titleDebug of all grids, incl. nested planes and patches, so all grids of a response show the same time.
 * A patched grid also shows the GridPatchEnum name of its patch, e.g. "Time 22:06:45.001 Patch Control".
 */
export function gridLoadTimeSet(gridPlaneDto: GridPlaneDto, label: 'Load' | 'Patch'): GridPlaneDto {
  const loadTime = `Time ${gridLoadTime(new Date())} ${label}`;
  // patchEnum: the patch that carries the grid (Grid, Lookup), otherwise the grid's own first patch (Control).
  const planeSet = (plane: GridPlaneDto, patchEnum?: GridPatchEnum): GridPlaneDto => ({ ...plane, ...(plane.grids && { grids: plane.grids.map((grid) => gridSet(grid, patchEnum ?? grid.patches?.[0]?.patchEnum)) }) });
  const gridSet = (grid: GridDto, patchEnum?: GridPatchEnum): GridDto => ({
    ...grid,
    ...(grid.titleDebug !== undefined && { titleDebug: grid.titleDebug.replace(GRID_LOAD_TIME_PLACEHOLDER, patchEnum !== undefined ? `${loadTime} ${GridPatchEnum[patchEnum]}` : loadTime) }),
    ...(grid.planes && { planes: grid.planes.map((plane) => plane && planeSet(plane, patchEnum)) }),
    ...(grid.patches && {
      patches: grid.patches.map((patch) => ({
        ...patch,
        ...(patch.grid && { grid: gridSet(patch.grid, patch.patchEnum) }),
        ...(patch.lookup && { lookup: gridSet(patch.lookup, patch.patchEnum) }),
      })),
    }),
  });
  return planeSet(gridPlaneDto);
}

/**
 * Returns gridDto with the toolbar (not if config.isToolbarHide), dataRows, the gridNavigatorRow (not if config.isNavigatorHide) and the footer (config.footerControls) as tables, and the state (rowKeys, multi selection, layoutEnum) and
 * setting shared by all layouts.
 */
function gridRenderResult<T extends object>(
  gridDto: GridDto,
  dtos: T[],
  state: GridStateDto,
  selectedMultiRowKeys: Set<string>,
  config: GridConfigDto,
  dataRows: GridRowDto[],
): GridDto {
  const layoutEnum = gridLayout(gridDto.state?.layoutEnum);
  const rowKeys: string[] = dtos.map((dto) => gridRowKey(dto, config));
  const selectedMultis = rowKeys.map((rowKey) => selectedMultiRowKeys.has(rowKey));
  return {
    ...gridDto,
    title: config.title,
    titleDebug: GRID_LOAD_TIME_PLACEHOLDER,
    tables: gridTables(
      config.isToolbarHide ? [] : [gridRenderToolbarRow(config, selectedMultis, layoutEnum)],
      dataRows,
      config.isNavigatorHide ? [] : [gridNavigatorRow()],
      config.footerControls !== undefined ? [{ cells: [{ cellEnum: GridCellEnum.Control, controls: config.footerControls }] }] : undefined,
    ),
    state: { ...gridDto.state, ...state, rowKeys, selectedMultis, layoutEnum },
    setting: { ...(config.isDeleteHide ? {} : { isSelectMultiPatch: true }), ...config.setting },
  };
}
