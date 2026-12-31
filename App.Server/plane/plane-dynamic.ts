import { GridCommandEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { dynamicColumnNameLoad, dynamicInsert, dynamicIsColumnName, dynamicLoad, dynamicTableLoad, dynamicUpdate } from '../util/db/util-dynamic.js';
import { DynamicDto, DynamicTableNameDto } from '../dto/db/dynamic-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridCellText, gridCellValue, gridColumns, gridDetailReset, gridFsp, gridHasCommand, gridRowValue } from '../util/core/util-grid.js';
import { gridColumnChooserLoad, gridColumnChooserOk, gridFilterMultiLoad, gridFilterMultiOk, gridLookupSet } from '../util/core/util-grid-lookup.js';
import { gridDataNew, gridDataSaveInsert, gridDataSaveUpdate } from '../util/core/util-grid-data.js';
import { gridRender } from '../util/core/util-grid-render.js';

/** Read-only grid of the distinct table names, so tableName is also its rowKey. */
const DYNAMIC_TABLE_NAME_CONFIG: GridConfigDto = {
  title: 'Table',
  columns: (['tableName'] as const satisfies readonly (keyof DynamicTableNameDto)[]).map(
    (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text, isReadOnly: true }),
  ),
  rowToKey: (row) => (row as DynamicTableNameDto).tableName,
  isDeleteHide: true,
  setting: { isSelectPatch: true },
};

/** The Data grid's columns depend on its table (gridDynamicDataColumns). */
const DYNAMIC_DATA_CONFIG: GridConfigDto = { title: 'Table Data', isDeleteHide: true };

/** Static columns of the Data grid: DynamicDto fields. A SchemaDto.columnName with one of these names is skipped, since a grid's column names are unique. */
const DYNAMIC_STATIC_COLUMN_NAMES: readonly string[] = ['tableName'] satisfies (keyof DynamicDto)[];

/**
 * Columns of the Data grid: the static columns (DYNAMIC_STATIC_COLUMN_NAMES, DynamicDto fields), then the dynamic ones (further DynamicDto fields):
 * the SchemaDto.columnName list of tableName, or the standard columns A, B if no tableName is selected.
 * Column names not allowed by dynamicIsColumnName (e.g. name) or that are static column names are skipped.
 * hiddenColumnNames (e.g. of a "content2" grid) get isHide. The editable columns of formRows (e.g. of a "content2" Form grid) are never hidden and are added at the end
 * if missing in the SchemaDto.columnName list, so all of them are saved.
 */
async function gridDynamicDataColumns(
  request: Request, tableName: string | undefined, hiddenColumnNames?: string[], formRows?: GridConfigColumnDto[][],
): Promise<GridConfigColumnDto[]> {
  const formColumnNames = (formRows ?? []).flat().filter((column) => !column.isReadOnly).map((column) => column.columnName).filter((columnName) => columnName !== undefined);
  const columnNames =
    tableName !== undefined
      ? (await dynamicColumnNameLoad(request, tableName)).filter((columnName) => !DYNAMIC_STATIC_COLUMN_NAMES.includes(columnName) && dynamicIsColumnName(columnName))
      : ['A', 'B'];
  const isHide = (columnName: string): boolean | undefined => (hiddenColumnNames?.includes(columnName) && !formColumnNames.includes(columnName)) || undefined;
  return [
    ...DYNAMIC_STATIC_COLUMN_NAMES.map((columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text, isHide: isHide(columnName) })),
    ...[...new Set([...columnNames, ...formColumnNames.filter((columnName) => !DYNAMIC_STATIC_COLUMN_NAMES.includes(columnName))])].map((columnName) => gridDynamicDataColumn(columnName, isHide(columnName))),
  ];
}

/** Dynamic column columnName of a DynamicDto grid: its value is the DynamicDto field columnName, which must be allowed by dynamicIsColumnName; also used by the "content2" Form grid. */
export function gridDynamicDataColumn(columnName: string, isHide?: boolean): GridConfigColumnDto {
  return { columnName, typeEnum: GridConfigTypeEnum.Text, isHide };
}

/**
 * Loads the "dynamic" plane: the read-only dynamic grid (GridPlaneDto.grids[0]) with the distinct SchemaDto.tableName values,
 * and the editable Data grid (grids[1]) with the DynamicDto rows of the tableName selected in grids[0] (all rows if none is selected).
 */
export async function planeDynamicLoad(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  // The Data grid depends on the reloaded dynamic grid (its selected row), so it is built afterwards.
  const gridDtoIn = gridPlaneDto.grids?.[0] ?? {};
  const dataGridDtoIn = gridPlaneDto.grids?.[1] ?? {};
  if (!gridHasCommand(dataGridDtoIn)) {
    // The Data grid depends on the reloaded dynamic grid's selected row, so it is built afterwards.
    const gridDto = await gridDynamicLoad(request, gridDtoIn);
    return { ...gridPlaneDto, grids: [gridDto, await gridDynamicDataLoad(request, dataGridDtoIn, gridDynamicSelectedTableName(gridDto))] };
  }

  // A command of the Data grid (e.g. Save) applies to the tableName it showed and runs first: the selection is by rowIndex, so it can be another tableName once the
  // dynamic grid is reloaded.
  const tableNameIn = gridDynamicSelectedTableName(gridDtoIn);
  const dataGridDto = await gridDynamicDataLoad(request, dataGridDtoIn, tableNameIn);
  const gridDto = await gridDynamicLoad(request, gridDtoIn);
  const tableName = gridDynamicSelectedTableName(gridDto);
  return { ...gridPlaneDto, grids: [gridDto, tableName === tableNameIn ? dataGridDto : await gridDynamicDataLoad(request, gridDetailReset(dataGridDtoIn), tableName)] };
}

/** Returns the tableName of the selected row of the dynamic grid (its rowKey), or undefined if no row is selected. */
function gridDynamicSelectedTableName(gridDto: GridDto): string | undefined {
  const selected = gridDto.state?.selectedRowIndex;
  return selected !== undefined ? gridDto.state?.rowKeys?.[selected] : undefined;
}

async function gridDynamicLoad(request: Request, gridDto: GridDto): Promise<GridDto> {
  const allDynamics = await dynamicTableLoad(request);

  // Filter Multi Ok: apply the chosen texts (GridStateDto.filterMultis) before the rows are built.
  gridFilterMultiOk(gridDto, DYNAMIC_TABLE_NAME_CONFIG.columns ?? [], allDynamics);

  // Filter-Sort-Page: dynamics holds only the rows of the current page.
  const { rows: dynamics, state: fspState } = gridFsp(allDynamics, DYNAMIC_TABLE_NAME_CONFIG.columns ?? [], gridDto.state);

  // No multi select: the grid has no Delete (isDeleteHide).
  const result = gridRender(gridDto, dynamics, gridColumns(DYNAMIC_TABLE_NAME_CONFIG.columns ?? []), fspState, new Set(), DYNAMIC_TABLE_NAME_CONFIG);

  // Lookup (planes[0]): Filter Multi (opened by planeDynamicPatch, kept open while planes[0].planeName is filterMulti).
  gridLookupSet(result, gridFilterMultiLoad(gridDto, DYNAMIC_TABLE_NAME_CONFIG.columns ?? [], allDynamics));

  // Command is transient: clear it so it isn't re-processed on a later request.
  result.command = undefined;

  return result;
}

/**
 * Builds the Data grid. tableName (the selected row of the dynamic grid, or the tableName of a "content2" grid) filters the rows and is the default tableName
 * of inserted rows; undefined shows all rows. rowFilter (e.g. the detail filter of a "content2" grid) further filters the rows, if set. newValues (e.g. the master
 * values of a "content2" detail grid) are set on every inserted row and shown as labels in the New row. isColumnChooser (e.g. a "content2" grid) adds the
 * toolbar's Column Chooser button (opened by gridDynamicDataColumnChooserLoad), showing only the chosen columns (GridStateDto.columnNames). hiddenColumnNames (e.g. of a
 * "content2" grid) are never shown, nor offered by the Column Chooser; newValues are still set on them. formRows (e.g. of a "content2" Form grid) is
 * GridConfigDto.formRows, used in the form layout only and not affected by the Column Chooser; its columns are also part of the other layouts (gridDynamicDataColumns). isDistinct (not used by any
 * plane yet, not together with formRows) shows one read-only row per distinct combination of the shown columns' texts (see gridDynamicDataDistinct).
 */
export async function gridDynamicDataLoad(
  request: Request, gridDto: GridDto, tableName: string | undefined, rowFilter?: (dynamic: DynamicDto) => boolean, newValues?: Record<string, string>,
  isColumnChooser?: boolean, hiddenColumnNames?: string[], formRows?: GridConfigColumnDto[][], isDistinct?: boolean,
): Promise<GridDto> {
  const dataColumns = await gridDynamicDataColumns(request, tableName, hiddenColumnNames, formRows);
  // Column Chooser Ok: apply the chosen columns (GridStateDto.columnNames) before the rows are built.
  gridColumnChooserOk(gridDto, dataColumns);
  const columns = gridColumns(dataColumns, gridDto.state);
  if (gridDto.command?.commandEnum === GridCommandEnum.Save) {
    await dynamicUpdate(request, await gridDataSaveUpdate<DynamicDto>(request, 'DynamicDto', gridDto, dataColumns));
    await gridDynamicDataSaveInsert(request, gridDto, tableName, dataColumns, newValues);
  }

  const rowFilterDynamics = (await dynamicLoad(request, tableName)).filter((dynamic) => rowFilter?.(dynamic) ?? true);
  const allDynamics = isDistinct ? gridDynamicDataDistinct(rowFilterDynamics, columns) : rowFilterDynamics;

  // Filter Multi Ok: apply the chosen texts (GridStateDto.filterMultis) before the rows are built.
  gridFilterMultiOk(gridDto, dataColumns, allDynamics);

  // Filter-Sort-Page: dynamics holds only the rows of the current page.
  const { rows: dynamics, state: fspState } = gridFsp(allDynamics, dataColumns, gridDto.state);

  // A distinct row stands for all rows of its key group, so it isn't edited; its rowKey is the _id of any row of its key group (see gridDynamicDataDistinct).
  const renderColumns = isDistinct ? columns.map((column): GridConfigColumnDto => ({ ...column, isReadOnly: true })) : columns;
  // No multi select: the grid has no Delete (isDeleteHide).
  const result = gridRender(gridDto, dynamics, renderColumns, fspState, new Set(), { ...DYNAMIC_DATA_CONFIG, isColumnChooser, formRows });

  if (gridDto.command?.commandEnum === GridCommandEnum.New) {
    gridDataNew(result, columns, newValues, formRows);
  }

  // Lookup (planes[0]): Column Chooser (opened by gridDynamicDataColumnChooserLoad, kept open while planes[0].planeName is columnChooser)
  // or Filter Multi (opened by planeDynamicPatch, kept open while planes[0].planeName is filterMulti).
  gridLookupSet(result, gridColumnChooserLoad(gridDto, dataColumns) ?? gridFilterMultiLoad(gridDto, dataColumns, allDynamics));

  // Command is transient: clear it so it isn't re-processed on a later request.
  result.command = undefined;

  return result;
}

/**
 * Returns one row per key group of dynamics, the key being the texts of columns (the shown columns): the first row of each group, in the order of dynamics.
 * So the row's _id (rowKey) is the _id of any row of its key group, e.g. the master value a detail grid reads by it (fieldNameMaster) is the same for every row of
 * the group if fieldNameMaster is a shown column.
 */
function gridDynamicDataDistinct(dynamics: DynamicDto[], columns: GridConfigColumnDto[]): DynamicDto[] {
  const result = new Map<string, DynamicDto>();
  for (const dynamic of dynamics) {
    const key = JSON.stringify(columns.map((column) => gridCellText(gridRowValue(dynamic, column), column)));
    if (!result.has(key)) {
      result.set(key, dynamic);
    }
  }
  return [...result.values()];
}

/**
 * Patches the "dynamic" plane's grids (dynamic grid GridPlaneDto.grids[0], Data grid grids[1]):
 * GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column);
 * GridCommandEnum.Select of a dynamic grid row replaces the Data grid with the rows of the selected tableName.
 */
export async function planeDynamicPatch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  const dataGridDto = gridPlaneDto.grids?.[1] ?? {};
  // The incoming state carries selected and the rowKeys of the loaded rows.
  const tableName = gridDynamicSelectedTableName(gridDto);
  if (gridDto.command?.commandEnum === GridCommandEnum.Select) {
    const grid = await gridDynamicDataLoad(request, gridDetailReset(dataGridDto), tableName);
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(gridDto, DYNAMIC_TABLE_NAME_CONFIG.columns ?? [], await dynamicTableLoad(request));
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }, {}] };
  }
  if (dataGridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = await gridDynamicDataFilterMultiLoad(request, dataGridDto, tableName);
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }] };
  }
  return { ...gridPlaneDto, grids: [{}, {}] };
}

/**
 * Returns the Filter Multi lookup plane (see gridFilterMultiLoad) of the Data grid gridDto with the DynamicDto rows of tableName (all rows if undefined), only those of
 * rowFilter if set, without hiddenColumnNames and with the columns of formRows (see gridDynamicDataLoad).
 */
export async function gridDynamicDataFilterMultiLoad(
  request: Request, gridDto: GridDto, tableName: string | undefined, rowFilter?: (dynamic: DynamicDto) => boolean, hiddenColumnNames?: string[], formRows?: GridConfigColumnDto[][],
): Promise<GridPlaneDto | undefined> {
  const dynamics = (await dynamicLoad(request, tableName)).filter((dynamic) => rowFilter?.(dynamic) ?? true);
  return gridFilterMultiLoad(gridDto, await gridDynamicDataColumns(request, tableName, hiddenColumnNames, formRows), dynamics);
}

/**
 * Returns the Column Chooser lookup plane (see gridColumnChooserLoad) of the Data grid gridDto with the columns of tableName without hiddenColumnNames and with those of formRows
 * (see gridDynamicDataLoad's isColumnChooser).
 */
export async function gridDynamicDataColumnChooserLoad(
  request: Request, gridDto: GridDto, tableName: string | undefined, hiddenColumnNames?: string[], formRows?: GridConfigColumnDto[][],
): Promise<GridPlaneDto | undefined> {
  return gridColumnChooserLoad(gridDto, await gridDynamicDataColumns(request, tableName, hiddenColumnNames, formRows));
}

/** New rows get tableName (the selected tableName) unless their tableName cell is entered. */
async function gridDynamicDataSaveInsert(
  request: Request, gridDto: GridDto, tableName: string | undefined, dataColumns: GridConfigColumnDto[], newValues: Record<string, string> | undefined,
): Promise<void> {
  // No tableName field if undefined (the driver would store null).
  const dynamics = gridDataSaveInsert<DynamicDto>(gridDto, dataColumns, () => (tableName !== undefined ? { tableName } : {}));
  const columns = gridColumns(dataColumns);

  // newValues (DynamicDto fields, like the fields a "content2" detail grid filters by) win over a modify of the same column (its value from text like a modify if it is a column).
  const values = Object.fromEntries(Object.entries(newValues ?? {}).map(([columnName, text]) => {
    const column = columns.find((column) => column.columnName === columnName);
    return [columnName, column !== undefined ? gridCellValue(text, column) : text];
  }));
  await dynamicInsert(request, dynamics.map((dynamic): DynamicDto => ({ ...dynamic, ...values })));
}
