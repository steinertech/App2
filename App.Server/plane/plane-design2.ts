import { gridCommandIsReload, GridCommandEnum, GridDto, GridLayoutEnum, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { design2Delete, design2Insert, design2Load, design2LoadByIds, design2Update } from '../util/db/util-design2.js';
import { Design2BandEnum, Design2Dto } from '../dto/db/design2-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridPatchDeleteMulti } from '../util/core/util-grid.js';
import { gridFilterMultiLoad } from '../util/core/util-grid-lookup.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';
import { gridRender } from '../util/core/util-grid-render.js';
import { indexToColumnNameExcel } from '../util/core/util-main.js';
import { designFormCount } from './plane-design.js';

/** The names of Design2BandEnum, e.g. "Header". */
const DESIGN2_BAND_ENUM_NAMES = Object.keys(Design2BandEnum).filter((key) => isNaN(Number(key)));

/** Parses a Design2BandEnum name (case-insensitive, e.g. "header") or number (e.g. "1"). "" is Design2BandEnum.None. */
function design2BandEnumFromText(text: string): Design2BandEnum {
  const value = text.trim();
  if (value === '') {
    return Design2BandEnum.None;
  }
  const name = DESIGN2_BAND_ENUM_NAMES.find((name) => name.toLowerCase() === value.toLowerCase());
  const result = name !== undefined ? Design2BandEnum[name as keyof typeof Design2BandEnum] : Number(value);
  if (!Number.isInteger(result) || Design2BandEnum[result] === undefined) {
    throw new Error(`Band "${text}" is not one of: ${DESIGN2_BAND_ENUM_NAMES.join(', ')}!`);
  }
  return result;
}

/** Parses a whole number, label naming the column in the error. Empty clears the value (null, since MongoDB's $set would skip or keep an undefined one). */
function design2WholeNumberFromText(label: string, text: string): number | null {
  const value = text.trim();
  if (value === '') {
    return null;
  }
  const result = Number(value);
  if (!Number.isInteger(result)) {
    throw new Error(`${label} "${text}" is not a whole number!`);
  }
  return result;
}

// name is not a column, so it's never sent to App.Web (design2Insert/design2Update set it: BandName/<bandName>/).
const DESIGN2_CONFIG: GridConfigDto = {
  title: 'Design2',
  columns: [
    { columnName: 'bandName' satisfies keyof Design2Dto, text: 'Band Name', typeEnum: GridConfigTypeEnum.Text },
    {
      columnName: 'bandEnum' satisfies keyof Design2Dto,
      text: 'Band Enum',
      typeEnum: GridConfigTypeEnum.Number,
      valueToText: (value) => Design2BandEnum[value as Design2BandEnum] ?? String(value),
      valueFromText: design2BandEnumFromText,
      rowToOptions: () => DESIGN2_BAND_ENUM_NAMES,
    },
    { columnName: 'sort' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Number, valueFromText: (text) => design2WholeNumberFromText('Sort', text) },
  ],
  setting: { isSelectPatch: true },
};

/** Columns of the Design2 Property grid for each Design2BandEnum of the selected row. */
const DESIGN2_PROPERTY_COLUMNS: Record<Design2BandEnum, GridConfigColumnDto[]> = {
  [Design2BandEnum.None]: [],
  [Design2BandEnum.Header]: [{ columnName: 'headerTitle' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Text }],
  [Design2BandEnum.Table]: [
    { columnName: 'tableTitle' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Text },
    { columnName: 'tableName' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Text },
  ],
  [Design2BandEnum.Form]: [
    { columnName: 'formTitle' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Text },
    { columnName: 'formTableName' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Text },
    { columnName: 'formRowCount' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Number, valueFromText: (text) => design2WholeNumberFromText('Form Row Count', text) },
    { columnName: 'formColumnCount' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Number, valueFromText: (text) => design2WholeNumberFromText('Form Column Count', text) },
  ],
};

// Detail grid of the Design2 grid: the properties of its selected Design2Dto row (columns by its bandEnum, see DESIGN2_PROPERTY_COLUMNS), one below the other (Stack). Only edit and Save, with the stackbar (search, sort): no toolbar, New and Delete.
const DESIGN2_PROPERTY_CONFIG: GridConfigDto = {
  title: 'Design2 Property',
  layoutEnum: GridLayoutEnum.Stack,
  isDeleteHide: true,
  isToolbarHide: true,
  setting: { isNewHide: true, isReloadPatch: true },
};

// Its columns depend on formColumnCount (see gridDesign2FormLoad). Read only, so no toolbar, find row, sort and navigator.
const DESIGN2_FORM_CONFIG: GridConfigDto = {
  title: 'Design2 Form',
  rowToKey: (row) => String((row as { rowIndex: number }).rowIndex),
  isDeleteHide: true,
  isToolbarHide: true,
  isFilterSortHide: true,
  isNavigatorHide: true,
};

/**
 * Loads the "design2" plane: the Design2 grid (GridPlaneDto.grids[0]), its detail Design2 Property grid (grids[1], the selected row)
 * and, if the selected row is a Design2BandEnum.Form, the Design2 Form grid (grids[2]) previewing it.
 */
export async function planeDesign2Load(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDtoIn = gridPlaneDto.grids?.[0] ?? {};
  const propertyGridDtoIn = gridPlaneDto.grids?.[1] ?? {};
  const rowKeyIn = design2SelectedRowKey(gridDtoIn);
  // A command of the Design2 Property grid (e.g. Save) applies to the row it showed and runs first.
  const propertyGridDto = propertyGridDtoIn.command !== undefined ? await gridDesign2PropertyLoad(request, propertyGridDtoIn, rowKeyIn) : undefined;

  const gridDto = await gridDesign2Load(request, gridDtoIn);

  // The Design2 Property grid depends on the reloaded Design2 grid's selected row: (re)built if not yet done or if another row is selected now.
  const rowKey = design2SelectedRowKey(gridDto);
  const isPropertyLoaded = propertyGridDto !== undefined && rowKey === rowKeyIn;
  // Built last: it reads the counts the Design2 Property grid may have saved.
  const formGridDto = await gridDesign2FormLoad(request, rowKey);
  return {
    ...gridPlaneDto,
    grids: [gridDto, isPropertyLoaded ? propertyGridDto : await gridDesign2PropertyLoad(request, {}, rowKey), ...(formGridDto !== undefined ? [formGridDto] : [])],
  };
}

/** The rowKey (_id) of the Design2 grid's selected row, or undefined if none is selected. */
function design2SelectedRowKey(gridDto: GridDto): string | undefined {
  const selected = gridDto.state?.selectedRowIndex;
  return selected !== undefined ? gridDto.state?.rowKeys?.[selected] : undefined;
}

/** Design2 grid: the Design2Dto rows of the project built by gridDataLoad, name set on Save by design2Update and design2Insert, (hard) deleted by design2Delete. */
async function gridDesign2Load(request: Request, gridDto: GridDto): Promise<GridDto> {
  return gridDataLoad<Design2Dto>(request, 'Design2Dto', gridDto, {
    ...DESIGN2_CONFIG,
    columns: DESIGN2_CONFIG.columns ?? [],
    save: async (updates, inserts) => {
      await design2Update(request, updates);
      await design2Insert(request, inserts);
    },
    delete: (ids) => design2Delete(request, ids),
  });
}

/**
 * Design2 Property grid, detail of the Design2 grid: the properties of the Design2Dto of rowKey (its selected row; no rows if undefined) that apply to its saved
 * bandEnum (DESIGN2_PROPERTY_COLUMNS; none if not set). Save updates only this row and these properties; the ones of another bandEnum keep their value.
 */
async function gridDesign2PropertyLoad(request: Request, gridDto: GridDto, rowKey: string | undefined): Promise<GridDto> {
  const load = async (): Promise<Design2Dto[]> => (rowKey !== undefined ? design2LoadByIds(request, [rowKey]) : []);
  const bandEnum = (await load())[0]?.bandEnum ?? Design2BandEnum.None;
  return gridDataLoad<Design2Dto>(request, 'Design2Dto', gridDto, {
    ...DESIGN2_PROPERTY_CONFIG,
    columns: DESIGN2_PROPERTY_COLUMNS[bandEnum] ?? [],
    load,
    // No New (isNewHide), so inserts are ignored.
    save: async (updates) => {
      await design2Update(request, updates);
    },
  });
}

/**
 * Design2 Form grid, preview of the Design2Dto of rowKey (the Design2 grid's selected row): formColumnCount header columns (named A, B, C, ... by
 * indexToColumnNameExcel) and formRowCount rows (each cell "Hello"), each count clamped by designFormCount. Undefined (no grid) if the row is not a Design2BandEnum.Form.
 */
async function gridDesign2FormLoad(request: Request, rowKey: string | undefined): Promise<GridDto | undefined> {
  const design2Dto = rowKey !== undefined ? (await design2LoadByIds(request, [rowKey]))[0] : undefined;
  if (design2Dto?.bandEnum !== Design2BandEnum.Form) {
    return undefined;
  }
  const columns = Array.from({ length: designFormCount(design2Dto.formColumnCount?.toString()) }, (_, columnIndex): GridConfigColumnDto => {
    const columnName = indexToColumnNameExcel(columnIndex);
    return { columnName, text: columnName, isReadOnly: true, rowToValue: () => 'Hello' };
  });
  const rowCount = columns.length > 0 ? designFormCount(design2Dto.formRowCount?.toString()) : 0;
  const rows = Array.from({ length: rowCount }, (_, rowIndex) => ({ rowIndex }));
  return gridRender({}, rows, columns, {}, new Set(), DESIGN2_FORM_CONFIG);
}

/**
 * Patches the "design2" plane's Design2 grid (GridPlaneDto.grids[0]): GridCommandEnum.Select (isSelectPatch) replaces the Design2 Property grid (grids[1]) with the
 * newly selected row and adds, replaces or removes the Design2 Form grid (grids[2], only for a Form row), GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column); any other command (SelectMulti) enables/disables
 * the DeleteMulti button. A reload or sort (gridCommandIsReload) of the Design2 Property grid (isReloadPatch) rebuilds only that grid.
 */
export async function planeDesign2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  const propertyGridDto = gridPlaneDto.grids?.[1] ?? {};
  if (gridCommandIsReload(propertyGridDto.command?.commandEnum)) {
    const grid = await gridDesign2PropertyLoad(request, propertyGridDto, design2SelectedRowKey(gridDto));
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.Select) {
    // The incoming state carries the selected row and the rowKeys of the loaded rows.
    const rowKey = design2SelectedRowKey(gridDto);
    const grid = await gridDesign2PropertyLoad(request, {}, rowKey);
    // Undefined (not a Form row) removes the grid.
    const formGrid = await gridDesign2FormLoad(request, rowKey);
    return {
      ...gridPlaneDto,
      grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }, { patches: [{ patchEnum: GridPatchEnum.Grid, grid: formGrid } satisfies GridPatchDto] }],
    };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(gridDto, DESIGN2_CONFIG.columns ?? [], await design2Load(request));
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }, {}] };
  }
  return { ...gridPlaneDto, grids: [await gridPatchDeleteMulti(request, gridDto), {}] };
}
