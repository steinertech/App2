import { gridCommandIsReload, GridCommandEnum, GridDto, GridLayoutEnum, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { design2Delete, design2Insert, design2Load, design2LoadByIds, design2Update } from '../util/db/util-design2.js';
import { Design2BandEnum, Design2Dto, Design2FormCellDto } from '../dto/db/design2-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridPatchDeleteMulti } from '../util/core/util-grid.js';
import { gridFilterMultiLoad } from '../util/core/util-grid-lookup.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';
import { gridRender } from '../util/core/util-grid-render.js';
import { indexToColumnNameExcel } from '../util/core/util-main.js';
import { gridDesign2MasterDetailFilterMultiLoad, gridDesign2MasterDetailLoad } from './plane-design2-master-detail.js';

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
  // isSelectColumnPatch: clicking another column of the selected row leaves a selected Design2 Form cell, so the row's own properties are shown again.
  setting: { isSelectPatch: true, isSelectColumnPatch: true },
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

/** Columns of the Design2 Property grid if a cell of the Design2 Form grid is selected. */
const DESIGN2_FORM_CELL_COLUMNS: GridConfigColumnDto[] = [
  { columnName: 'formFieldName' satisfies keyof Design2FormCellDto, typeEnum: GridConfigTypeEnum.Text },
  { columnName: 'formColumnSpan' satisfies keyof Design2FormCellDto, typeEnum: GridConfigTypeEnum.Number, valueFromText: (text) => design2WholeNumberFromText('Form Column Span', text) },
  { columnName: 'formRowSpan' satisfies keyof Design2FormCellDto, typeEnum: GridConfigTypeEnum.Number, valueFromText: (text) => design2WholeNumberFromText('Form Row Span', text) },
];

// Detail grid of the Design2 grid: the properties of its selected Design2Dto row (columns by its bandEnum, see DESIGN2_PROPERTY_COLUMNS) or of the selected Design2 Form cell (DESIGN2_FORM_CELL_COLUMNS), one below the other (Stack). Only edit and Save, with the stackbar (search, sort): no toolbar, New and Delete.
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
  setting: { isSelectPatch: true, isSelectColumnPatch: true },
};

/**
 * Loads the "design2" plane: the Design2 grid (GridPlaneDto.grids[0]), its detail Design2 Property grid (grids[1], the selected row, or the cell selected in grids[3]),
 * the Design2 Master Detail grid (grids[2], on which no other grid depends) and, if the selected row is a Design2BandEnum.Form, the Design2 Form grid (grids[3]) previewing it.
 * The Design2 Form grid must stay the last one, since App.Web moves up the grids after a removed one.
 */
export async function planeDesign2Load(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDtoIn = gridPlaneDto.grids?.[0] ?? {};
  const propertyGridDtoIn = gridPlaneDto.grids?.[1] ?? {};
  const formGridDtoIn = gridPlaneDto.grids?.[3] ?? {};
  const rowKeyIn = design2SelectedRowKey(gridDtoIn);
  // A command of the Design2 Property grid (e.g. Save) applies to the row (or form cell) it showed and runs first.
  const propertyGridDto = propertyGridDtoIn.command !== undefined ? await gridDesign2PropertyLoad(request, propertyGridDtoIn, rowKeyIn, formGridDtoIn) : undefined;

  const gridDto = await gridDesign2Load(request, gridDtoIn);

  // The Design2 Property grid depends on the reloaded Design2 grid's selected row: (re)built if not yet done or if another row is selected now.
  const rowKey = design2SelectedRowKey(gridDto);
  const isPropertyLoaded = propertyGridDto !== undefined && rowKey === rowKeyIn;
  // The selected form cell is only kept for the same row.
  const formGridDtoSelected = rowKey === rowKeyIn ? formGridDtoIn : {};
  // Built last: it reads the counts the Design2 Property grid may have saved.
  const formGridDto = await gridDesign2FormLoad(request, rowKey, formGridDtoSelected);
  const masterDetailGridDto = await gridDesign2MasterDetailLoad(request, gridPlaneDto.grids?.[2] ?? {});
  return {
    ...gridPlaneDto,
    grids: [
      gridDto,
      isPropertyLoaded ? propertyGridDto : await gridDesign2PropertyLoad(request, {}, rowKey, formGridDtoSelected),
      masterDetailGridDto,
      ...(formGridDto !== undefined ? [formGridDto] : []),
    ],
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

/** Clamps a formRowCount or formColumnCount to 0..50 (not set or not a whole number is 0). */
function design2FormCount(count: number | null | undefined): number {
  return typeof count === 'number' && Number.isInteger(count) ? Math.min(Math.max(count, 0), 50) : 0;
}

/** Returns the column names (A, B, C, ... by indexToColumnNameExcel) and the row count of the form of design2Dto, each count clamped by design2FormCount; none if it is not a Design2BandEnum.Form. Also used by the "content2" plane. */
export function design2FormSize(design2Dto: Design2Dto | undefined): { columnNames: string[]; rowCount: number } {
  if (design2Dto?.bandEnum !== Design2BandEnum.Form) {
    return { columnNames: [], rowCount: 0 };
  }
  const columnNames = Array.from({ length: design2FormCount(design2Dto.formColumnCount) }, (_, columnIndex) => indexToColumnNameExcel(columnIndex));
  return { columnNames, rowCount: columnNames.length > 0 ? design2FormCount(design2Dto.formRowCount) : 0 };
}

/** Position of a cell of the Design2 Form grid. */
type Design2FormCellPosition = Required<Pick<Design2FormCellDto, 'rowIndex' | 'columnName'>>;

/** Returns the selected cell of the Design2 Form grid formGridDto, or undefined if none is selected or it isn't in the form of design2Dto (anymore). */
function design2FormCellSelected(design2Dto: Design2Dto | undefined, formGridDto: GridDto): Design2FormCellPosition | undefined {
  // Comes from App.Web.
  const rowIndex = formGridDto.state?.selectedRowIndex;
  const columnName = formGridDto.state?.selectedColumnName;
  const { columnNames, rowCount } = design2FormSize(design2Dto);
  if (rowIndex === undefined || columnName === undefined || !Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rowCount || !columnNames.includes(columnName)) {
    return undefined;
  }
  return { rowIndex, columnName };
}

/** GridStateDto.context key of the Design2 Property grid: the rowKey of the Design2 row it shows. */
const DESIGN2_CONTEXT_ROW_KEY = 'rowKey';

/**
 * Design2 Property grid, detail of the Design2 grid: the properties of the Design2Dto of rowKey (its selected row; no rows if undefined) that apply to its saved
 * bandEnum (DESIGN2_PROPERTY_COLUMNS; none if not set), or, if a cell is selected in the Design2 Form grid formGridDto, those of that cell (gridDesign2FormCellPropertyLoad).
 * Save updates only this row and these properties; the ones of another bandEnum keep their value.
 */
async function gridDesign2PropertyLoad(request: Request, gridDtoIn: GridDto, rowKey: string | undefined, formGridDto: GridDto): Promise<GridDto> {
  const gridDto: GridDto = { ...gridDtoIn, state: { ...gridDtoIn.state, context: { [DESIGN2_CONTEXT_ROW_KEY]: rowKey } } };
  const load = async (): Promise<Design2Dto[]> => (rowKey !== undefined ? design2LoadByIds(request, [rowKey]) : []);
  const design2Dto = (await load())[0];
  const cell = design2FormCellSelected(design2Dto, formGridDto);
  if (cell !== undefined) {
    return gridDesign2FormCellPropertyLoad(request, gridDto, load, cell);
  }
  const bandEnum = design2Dto?.bandEnum ?? Design2BandEnum.None;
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

/** The Design2Dto with the properties of one of its formCells as its own fields: the row of gridDesign2FormCellPropertyLoad. */
type Design2FormCellRow = Design2Dto & Pick<Design2FormCellDto, 'formFieldName' | 'formColumnSpan' | 'formRowSpan'>;

/** Design2 Property grid of cell (DESIGN2_FORM_CELL_COLUMNS): one row, the Design2Dto of load, its rowKey the _id. Save writes the modified properties into the cell's Design2Dto.formCells entry, added if missing. */
async function gridDesign2FormCellPropertyLoad(request: Request, gridDto: GridDto, load: () => Promise<Design2Dto[]>, cell: Design2FormCellPosition): Promise<GridDto> {
  const isCell = (formCell: Design2FormCellDto): boolean => formCell.rowIndex === cell.rowIndex && formCell.columnName === cell.columnName;
  return gridDataLoad<Design2FormCellRow>(request, 'Design2Dto', gridDto, {
    ...DESIGN2_PROPERTY_CONFIG,
    columns: DESIGN2_FORM_CELL_COLUMNS,
    load: async () =>
      (await load()).map((design2Dto): Design2FormCellRow => {
        const { formFieldName, formColumnSpan, formRowSpan } = design2Dto.formCells?.find(isCell) ?? {};
        return { ...design2Dto, formFieldName, formColumnSpan, formRowSpan };
      }),
    // No New (isNewHide), so inserts are ignored.
    save: async (updates) => {
      const design2Dtos = updates.map(({ formFieldName, formColumnSpan, formRowSpan, ...design2Dto }): Design2Dto => {
        const formCells = design2Dto.formCells ?? [];
        // undefined is not modified (an emptied one is "" or null), so it keeps its saved value.
        const formCell: Design2FormCellDto = {
          ...(formCells.find(isCell) ?? cell),
          ...(formFieldName !== undefined && { formFieldName }),
          ...(formColumnSpan !== undefined && { formColumnSpan }),
          ...(formRowSpan !== undefined && { formRowSpan }),
        };
        return { ...design2Dto, formCells: [...formCells.filter((formCell) => !isCell(formCell)), formCell] };
      });
      await design2Update(request, design2Dtos);
    },
  });
}

/**
 * Design2 Form grid, preview of the Design2Dto of rowKey (the Design2 grid's selected row): the columns and rows of design2FormSize, each cell "Hello".
 * Selecting a cell shows its properties in the Design2 Property grid. Of gridDto only the selected cell is kept, if it is still in the form.
 * Undefined (no grid) if the row is not a Design2BandEnum.Form.
 */
async function gridDesign2FormLoad(request: Request, rowKey: string | undefined, gridDto: GridDto): Promise<GridDto | undefined> {
  const design2Dto = rowKey !== undefined ? (await design2LoadByIds(request, [rowKey]))[0] : undefined;
  if (design2Dto?.bandEnum !== Design2BandEnum.Form) {
    return undefined;
  }
  const { columnNames, rowCount } = design2FormSize(design2Dto);
  const columns = columnNames.map((columnName): GridConfigColumnDto => ({ columnName, text: columnName, isReadOnly: true, rowToValue: () => 'Hello' }));
  const rows = Array.from({ length: rowCount }, (_, rowIndex) => ({ rowIndex }));
  const cell = design2FormCellSelected(design2Dto, gridDto);
  const state = cell !== undefined ? { selectedRowIndex: cell.rowIndex, selectedColumnName: cell.columnName } : {};
  return gridRender({}, rows, columns, state, new Set(), DESIGN2_FORM_CONFIG);
}

/**
 * Patches the "design2" plane's Design2 grid (GridPlaneDto.grids[0]): GridCommandEnum.Select (isSelectPatch, isSelectColumnPatch) replaces the Design2 Property grid (grids[1]) with the
 * newly selected row and adds, replaces or removes the Design2 Form grid (grids[3], only for a Form row; no cell selected), GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column); any other command (SelectMulti) enables/disables
 * the DeleteMulti button. A reload or sort (gridCommandIsReload) of the Design2 Property grid (isReloadPatch) rebuilds only that grid.
 * GridCommandEnum.Select of a Design2 Form grid cell replaces the Design2 Property grid with the properties of that cell.
 * The Design2 Master Detail grid (grids[2]) answers FilterMulti and SelectMulti like the Design2 grid.
 */
export async function planeDesign2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  const propertyGridDto = gridPlaneDto.grids?.[1] ?? {};
  const masterDetailGridDto = gridPlaneDto.grids?.[2] ?? {};
  const formGridDto = gridPlaneDto.grids?.[3] ?? {};
  if (gridCommandIsReload(propertyGridDto.command?.commandEnum)) {
    const grid = await gridDesign2PropertyLoad(request, propertyGridDto, design2SelectedRowKey(gridDto), formGridDto);
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }, {}] };
  }
  if (formGridDto.command?.commandEnum === GridCommandEnum.Select) {
    // The Design2 Form grid keeps its selection (App.Web keeps the sent state), only the Design2 Property grid is replaced.
    const grid = await gridDesign2PropertyLoad(request, {}, design2SelectedRowKey(gridDto), formGridDto);
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }, {}, {}] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.Select) {
    // The incoming state carries the selected row and the rowKeys of the loaded rows.
    const rowKey = design2SelectedRowKey(gridDto);
    // Only the column changed and no form cell is selected: the row's properties are already shown, so keep them (and their unsaved changes).
    if (rowKey !== undefined && propertyGridDto.state?.context?.[DESIGN2_CONTEXT_ROW_KEY] === rowKey && formGridDto.state?.selectedColumnName === undefined) {
      return { ...gridPlaneDto, grids: [{}, {}, {}] };
    }
    const grid = await gridDesign2PropertyLoad(request, {}, rowKey, {});
    // Undefined (not a Form row) removes the grid.
    const formGrid = await gridDesign2FormLoad(request, rowKey, {});
    return {
      ...gridPlaneDto,
      grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }, {}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid: formGrid } satisfies GridPatchDto] }],
    };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(gridDto, DESIGN2_CONFIG.columns ?? [], await design2Load(request));
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }, {}, {}] };
  }
  if (masterDetailGridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = await gridDesign2MasterDetailFilterMultiLoad(request, masterDetailGridDto);
    return { ...gridPlaneDto, grids: [{}, {}, { patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }] };
  }
  if (masterDetailGridDto.command !== undefined) {
    return { ...gridPlaneDto, grids: [{}, {}, await gridPatchDeleteMulti(request, masterDetailGridDto)] };
  }
  return { ...gridPlaneDto, grids: [await gridPatchDeleteMulti(request, gridDto), {}, {}] };
}
