import { GridCommandEnum, GridDto, GridLayoutEnum, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { GridConfigColumnDto, GridConfigDto, GridConfigTypeEnum } from '../dto/grid-config-dto.js';
import { DynamicDto } from '../dto/db/dynamic-dto.js';
import { Design2BandEnum, Design2Dto, Design2FormCellDto } from '../dto/db/design2-dto.js';
import { design2Load, design2LoadByIds } from '../util/db/util-design2.js';
import { design2MasterDetailIsEffective, design2MasterDetailLoad } from '../util/db/util-design2-master-detail.js';
import { dynamicInsert, dynamicIsColumnName, dynamicLoad, dynamicLoadByIds, dynamicUpdate } from '../util/db/util-dynamic.js';
import { gridCellText, gridFsp, gridFspCompare, gridRowValue } from '../util/core/util-grid.js';
import { gridDataNew, gridDataSaveInsert, gridDataSaveUpdate } from '../util/core/util-grid-data.js';
import { gridRender } from '../util/core/util-grid-render.js';
import { design2FormSize } from './plane-design2.js';
import { gridDynamicDataColumn, gridDynamicDataColumnChooserLoad, gridDynamicDataFilterMultiLoad, gridDynamicDataLoad } from './plane-dynamic.js';

/** Grid of a row without data (no design2TableName): only its title. */
const CONTENT2_NO_DATA_CONFIG: GridConfigDto = { title: 'No Data', isToolbarHide: true, isNavigatorHide: true, isFilterSortHide: true, isDeleteHide: true };

/** GridStateDto.context key holding the _id (ObjectId hex) of the Design2Dto a "content2" grid is built from, so a grid keeps its state if the Design2Dto rows change. */
const CONTENT2_CONTEXT_DESIGN2_ID = 'design2Id';

/** Returns the _id (ObjectId hex) of the Design2Dto gridDto is built from, or undefined if missing. */
function gridContent2Design2Id(gridDto: GridDto): string | undefined {
  const id = gridDto.state?.context?.[CONTENT2_CONTEXT_DESIGN2_ID];
  return typeof id === 'string' ? id : undefined;
}

/** Returns the table name of a Table or Form row, or undefined if empty or for another bandEnum: its grid loads no data. */
function design2TableName(design2Dto: Design2Dto): string | undefined {
  switch (design2Dto.bandEnum) {
    case Design2BandEnum.Table:
      return design2Dto.tableName || undefined;
    case Design2BandEnum.Form:
      return design2Dto.formTableName || undefined;
    default:
      return undefined;
  }
}

/** Columns not shown in the grid of a Table row: tableName, since all its rows have the same one (still set on inserted rows). */
const CONTENT2_TABLE_HIDDEN_COLUMN_NAMES: string[] = ['tableName' satisfies keyof DynamicDto];

/** Returns the title property of the row's bandEnum (for a Table or Form row its table name if empty, see design2TableName), its bandName if empty. */
function design2Title(design2Dto: Design2Dto): string | undefined {
  const titles: Partial<Record<Design2BandEnum, string>> = {
    [Design2BandEnum.Header]: design2Dto.headerTitle,
    [Design2BandEnum.Table]: design2Dto.tableTitle,
    [Design2BandEnum.Form]: design2Dto.formTitle,
  };
  return titles[design2Dto.bandEnum ?? Design2BandEnum.None] || design2TableName(design2Dto) || design2Dto.bandName;
}

/** An effective Design2 Master Detail (design2MasterDetailIsEffective) between two grids of the plane, by grid index. */
interface Content2MasterDetail {
  masterIndex: number;
  fieldNameMaster: string;
  detailIndex: number;
  fieldNameDetail: string;
}

/**
 * Returns the effective Design2 Master Details of the project between the grids of design2Dtos (the row of each grid, undefined if not found). One whose master or detail band
 * is missing or loads no data (no design2TableName), or that is its own master, is ignored.
 */
async function content2MasterDetailsLoad(request: Request, design2Dtos: (Design2Dto | undefined)[]): Promise<Content2MasterDetail[]> {
  const bandIndex = (bandName: string | undefined): number =>
    design2Dtos.findIndex((design2Dto) => design2Dto !== undefined && (design2Dto.bandName ?? '') === (bandName ?? '') && design2TableName(design2Dto) !== undefined);
  return (await design2MasterDetailLoad(request))
    .filter(design2MasterDetailIsEffective)
    .map((masterDetail): Content2MasterDetail => ({
      masterIndex: bandIndex(masterDetail.bandNameMaster),
      fieldNameMaster: masterDetail.fieldNameMaster ?? '',
      detailIndex: bandIndex(masterDetail.bandNameDetail),
      fieldNameDetail: masterDetail.fieldNameDetail ?? '',
    }))
    .filter(({ masterIndex, detailIndex }) => masterIndex !== -1 && detailIndex !== -1 && masterIndex !== detailIndex);
}

/**
 * Returns the order (grid indexes) to build gridCount grids in: firstIndex (if not -1), then every master grid before its detail grids, so they read its reloaded selection;
 * otherwise in band order (also the fallback for a cycle, rejected on Save but e.g. left by a band rename).
 */
function content2BuildOrder(gridCount: number, masterDetails: Content2MasterDetail[], firstIndex: number): number[] {
  const result: number[] = firstIndex !== -1 ? [firstIndex] : [];
  while (result.length < gridCount) {
    const remaining = [...Array(gridCount).keys()].filter((gridIndex) => !result.includes(gridIndex));
    result.push(remaining.find((gridIndex) => masterDetails.every(({ masterIndex, detailIndex }) => detailIndex !== gridIndex || result.includes(masterIndex))) ?? remaining[0]);
  }
  return result;
}

/** The master values of a detail grid (see content2DetailLoad). */
interface Content2Detail {
  /** Only the DynamicDto rows the detail grid shows. */
  rowFilter: (dynamic: DynamicDto) => boolean;
  /** fieldNameDetail → master value, set on every row inserted by the detail grid (New); without the fields whose master grid has no row selected or that can't be written (dynamicIsColumnName). */
  newValues: Record<string, string>;
}

/**
 * Returns the master values of the grid gridIndex of gridDtos: for each of masterDetails it is the detail of, the fieldNameMaster value of the master grid's selected row, loaded by id.
 * The grid shows only the rows whose fieldNameDetail equals it (no rows if a master grid has no row selected) and sets it on its inserted rows. undefined (all rows) if it is no detail grid.
 */
async function content2DetailLoad(request: Request, masterDetails: Content2MasterDetail[], gridIndex: number, gridDtos: GridDto[]): Promise<Content2Detail | undefined> {
  // fieldNameDetail and its master value, undefined if the master grid has no row selected.
  const detailValues: [string, string | undefined][] = [];
  for (const { masterIndex, fieldNameMaster, fieldNameDetail } of masterDetails.filter(({ detailIndex }) => detailIndex === gridIndex)) {
    const state = gridDtos[masterIndex].state;
    const rowKey = state?.selectedRowIndex !== undefined ? state.rowKeys?.[state.selectedRowIndex] : undefined;
    const [masterDynamic] = rowKey ? await dynamicLoadByIds(request, [rowKey]) : [];
    detailValues.push([fieldNameDetail, masterDynamic !== undefined ? gridCellText(gridRowValue(masterDynamic, { columnName: fieldNameMaster }), {}) : undefined]);
  }
  if (detailValues.length === 0) {
    return undefined;
  }
  return {
    rowFilter: (dynamic) => detailValues.every(([fieldNameDetail, value]) => value !== undefined && gridCellText(gridRowValue(dynamic, { columnName: fieldNameDetail }), {}) === value),
    newValues: Object.fromEntries(detailValues.filter((detailValue): detailValue is [string, string] => detailValue[1] !== undefined && dynamicIsColumnName(detailValue[0]))),
  };
}

/**
 * Builds the grid gridIndex of gridDtos from its row design2Dto: for a Table the Data grid of the "dynamic" plane with a Column Chooser, for a Form gridContent2FormLoad, with the
 * DynamicDto rows of its table (design2TableName), as a detail grid only those of its master values (content2DetailLoad), as a master grid with isSelectPatch; without table name no data. Titled by design2Title.
 */
async function gridContent2Load(request: Request, design2Dto: Design2Dto, masterDetails: Content2MasterDetail[], gridIndex: number, gridDtos: GridDto[]): Promise<GridDto> {
  const gridDto = gridDtos[gridIndex];
  const title = design2Title(design2Dto);
  const tableName = design2TableName(design2Dto);
  if (tableName === undefined) {
    // No data: only the context is kept, not e.g. an open lookup or unsaved modifies from before the Design2Dto row changed.
    return { ...gridRender({ state: { context: gridDto.state?.context } }, [], [], {}, new Set(), CONTENT2_NO_DATA_CONFIG), title };
  }
  const detail = await content2DetailLoad(request, masterDetails, gridIndex, gridDtos);
  const grid = design2Dto.bandEnum === Design2BandEnum.Form
    ? await gridContent2FormLoad(request, gridDto, design2Dto, tableName, detail)
    : await gridDynamicDataLoad(request, gridDto, tableName, detail?.rowFilter, detail?.newValues, true, CONTENT2_TABLE_HIDDEN_COLUMN_NAMES);
  const isMaster = masterDetails.some(({ masterIndex }) => masterIndex === gridIndex);
  return { ...grid, title, setting: isMaster ? { ...grid.setting, isSelectPatch: true } : grid.setting };
}

/**
 * Returns per form row the shown cells of a form of columnNames and rowCount: its formCells entry (one without properties if missing) with the effective formColumnSpan and
 * formRowSpan (at least 1; cut off at the edge of the form and, to the right, at a cell reaching down from a row above). A cell covered by the span of another one (above or to
 * the left) is left out, so its field is not shown.
 */
function content2FormCells(formCells: Design2FormCellDto[], columnNames: string[], rowCount: number): Design2FormCellDto[][] {
  // Per form row: whether each column is covered by an already placed cell.
  const covered = Array.from({ length: rowCount }, () => columnNames.map(() => false));
  return covered.map((coveredRow, rowIndex) => columnNames.flatMap((columnName, columnIndex): Design2FormCellDto[] => {
    if (coveredRow[columnIndex]) {
      return [];
    }
    const formCell = formCells.find((formCell) => formCell.rowIndex === rowIndex && formCell.columnName === columnName);
    const coveredIndex = coveredRow.indexOf(true, columnIndex);
    const columnSpanMax = (coveredIndex !== -1 ? coveredIndex : columnNames.length) - columnIndex;
    const formColumnSpan = Math.min(Math.max(formCell?.formColumnSpan ?? 1, 1), columnSpanMax);
    const formRowSpan = Math.min(Math.max(formCell?.formRowSpan ?? 1, 1), rowCount - rowIndex);
    covered.slice(rowIndex, rowIndex + formRowSpan).forEach((row) => row.fill(true, columnIndex, columnIndex + formColumnSpan));
    return [{ ...formCell, rowIndex, columnName, formColumnSpan, formRowSpan }];
  }));
}

/**
 * Builds the grid of the Form row design2Dto, always in the form layout (no toolbar, so no Layout button): the header columns A, B, C, ... and the rows of design2FormSize, each cell
 * its formFieldName ("Cell" if empty) above a text box with that field of the DynamicDto row (the label "Empty" if formFieldName is empty or not allowed by dynamicIsColumnName),
 * the whole form repeated for each DynamicDto row of the current page (every cell's rowIndex being that row's index on the page), followed by the navigator.
 * Only the rows of tableName and detail are shown. New appends one empty form; Save writes the text boxes into their rows and inserts new ones with tableName and detail's newValues.
 * A cell covers formColumnSpan columns and formRowSpan rows (content2FormCells).
 */
async function gridContent2FormLoad(request: Request, gridDto: GridDto, design2Dto: Design2Dto, tableName: string, detail: Content2Detail | undefined): Promise<GridDto> {
  const { columnNames, rowCount } = design2FormSize(design2Dto);
  const isForm = rowCount > 0;
  // A text box's columnName is its formFieldName (not A, B, ..., which repeat for every form row, while a modify is identified by its rowIndex and columnName).
  const formRows = content2FormCells(design2Dto.formCells ?? [], columnNames, rowCount).map((formCells) => formCells.map((formCell): GridConfigColumnDto => {
    const fieldName = formCell.formFieldName?.trim() || undefined;
    const span = { columnSpan: formCell.formColumnSpan, rowSpan: formCell.formRowSpan };
    return fieldName !== undefined && dynamicIsColumnName(fieldName)
      ? { ...gridDynamicDataColumn(fieldName), text: fieldName, ...span }
      : { columnName: formCell.columnName, text: fieldName ?? 'Cell', isReadOnly: true, rowToValue: () => 'Empty', ...span };
  }));
  // One column per field name, so only the fields of the form are saved.
  const columns = [...new Map(formRows.flat().filter((column) => !column.isReadOnly).map((column) => [column.columnName, column])).values()];

  if (gridDto.command?.commandEnum === GridCommandEnum.Save) {
    await dynamicUpdate(request, await gridDataSaveUpdate<DynamicDto>(request, 'DynamicDto', gridDto, columns));
    // The master values win over a modify of the same field, so the detail grid shows the inserted row.
    const inserts = gridDataSaveInsert<DynamicDto>(gridDto, columns, () => ({ tableName }));
    await dynamicInsert(request, inserts.map((dynamic): DynamicDto => ({ ...dynamic, ...detail?.newValues })));
  }

  const dynamics = (await dynamicLoad(request, tableName)).filter((dynamic) => detail?.rowFilter(dynamic) ?? true);
  // Filter-Sort-Page: no columns, so no filter or sort.
  const { rows, state } = gridFsp(dynamics, [], gridDto.state);

  const config: GridConfigDto = {
    title: 'Form',
    layoutEnum: GridLayoutEnum.Form,
    formRows,
    formHeaders: isForm ? columnNames : undefined,
    isDeleteHide: true,
    isToolbarHide: true,
  };
  // Of the incoming state only context, page and selection are kept, not e.g. the layout from before the row became a Form; the selected column only with its row.
  const selectedColumnName = gridDto.state?.selectedRowIndex !== undefined ? gridDto.state.selectedColumnName : undefined;
  const result = gridRender({ state: { context: gridDto.state?.context, selectedColumnName } }, rows, columns, state, new Set(), config);

  if (gridDto.command?.commandEnum === GridCommandEnum.New) {
    gridDataNew(result, columns, detail?.newValues, formRows);
  }
  return result;
}

/**
 * Loads the "content2" plane: one grid (gridContent2Load) per Design2Dto row of the project (any bandEnum), ordered by sort (rows without sort last).
 * An incoming grid is matched to its row by GridStateDto.context, not by its index.
 */
export async function planeContent2Load(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const design2Dtos = (await design2Load(request)).sort((a, b) => gridFspCompare(a.sort, b.sort, GridConfigTypeEnum.Number, 1));
  const gridDtos = design2Dtos.map((design2Dto): GridDto => {
    const id = design2Dto._id?.toHexString();
    return gridPlaneDto.grids?.find((gridDto) => gridContent2Design2Id(gridDto) === id) ?? { state: { context: { [CONTENT2_CONTEXT_DESIGN2_ID]: id } } };
  });
  const masterDetails = await content2MasterDetailsLoad(request, design2Dtos);

  // The grid with a command first: its Save can change the rows of the other grids. As a detail grid it reads the master selection sent by App.Web, which its rows were shown for.
  const commandIndex = gridDtos.findIndex((gridDto) => gridDto.command !== undefined);
  // Each built grid replaces the incoming one, so its detail grids read its reloaded selection.
  for (const gridIndex of content2BuildOrder(gridDtos.length, masterDetails, commandIndex)) {
    gridDtos[gridIndex] = await gridContent2Load(request, design2Dtos[gridIndex], masterDetails, gridIndex, gridDtos);
  }
  return { ...gridPlaneDto, grids: gridDtos };
}

/**
 * Patches the "content2" plane's grids: for a Table row GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column, for a detail grid only of the rows it
 * shows) and GridCommandEnum.ColumnChooser the Column Chooser lookup of the grid that sent it; GridCommandEnum.Select of a master grid (isSelectPatch) replaces its detail
 * grids (gridContent2SelectPatch).
 */
export async function planeContent2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDtos = gridPlaneDto.grids ?? [];
  const grids = gridDtos.map((): GridDto => ({}));
  const gridIndex = gridDtos.findIndex((gridDto) => gridDto.command !== undefined);
  const commandEnum = gridDtos[gridIndex]?.command?.commandEnum;
  if (commandEnum !== GridCommandEnum.FilterMulti && commandEnum !== GridCommandEnum.ColumnChooser && commandEnum !== GridCommandEnum.Select) {
    return { ...gridPlaneDto, grids };
  }
  // The row of each grid, undefined if deleted meanwhile.
  const design2DtosLoaded = await design2LoadByIds(request, gridDtos.map(gridContent2Design2Id).filter((id) => id !== undefined));
  const design2Dtos = gridDtos.map((gridDto) => design2DtosLoaded.find((design2Dto) => design2Dto._id?.toHexString() === gridContent2Design2Id(gridDto)));
  const design2Dto = design2Dtos[gridIndex];
  const tableName = design2Dto !== undefined ? design2TableName(design2Dto) : undefined;
  if (design2Dto === undefined || tableName === undefined || (commandEnum !== GridCommandEnum.Select && design2Dto.bandEnum !== Design2BandEnum.Table)) {
    return { ...gridPlaneDto, grids };
  }
  const gridDto = gridDtos[gridIndex];
  if (commandEnum === GridCommandEnum.ColumnChooser) {
    grids[gridIndex] = gridContent2LookupPatch(await gridDynamicDataColumnChooserLoad(request, gridDto, tableName, CONTENT2_TABLE_HIDDEN_COLUMN_NAMES));
    return { ...gridPlaneDto, grids };
  }
  const masterDetails = await content2MasterDetailsLoad(request, design2Dtos);
  if (commandEnum === GridCommandEnum.FilterMulti) {
    const detail = await content2DetailLoad(request, masterDetails, gridIndex, gridDtos);
    grids[gridIndex] = gridContent2LookupPatch(await gridDynamicDataFilterMultiLoad(request, gridDto, tableName, detail?.rowFilter, CONTENT2_TABLE_HIDDEN_COLUMN_NAMES));
    return { ...gridPlaneDto, grids };
  }
  for (const [detailIndex, grid] of await gridContent2SelectPatch(request, design2Dtos, masterDetails, gridIndex, gridDtos)) {
    grids[detailIndex] = { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] };
  }
  return { ...gridPlaneDto, grids };
}

/** Returns the patch opening lookupPlane. */
function gridContent2LookupPatch(lookupPlane: GridPlaneDto | undefined): GridDto {
  return { patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] };
}

/**
 * Returns the detail grids (by grid index) of the master grid selectIndex, whose selected row changed, rebuilt with its new selection, and recursively the detail grids of these.
 * Each starts on the first page with no selection, sort or filter (gridFsp then selects its first row).
 */
async function gridContent2SelectPatch(
  request: Request, design2Dtos: (Design2Dto | undefined)[], masterDetails: Content2MasterDetail[], selectIndex: number, gridDtos: GridDto[],
): Promise<Map<number, GridDto>> {
  // A Set iterates also the indexes added meanwhile, each once (also for a cycle).
  const gridIndexes = new Set([selectIndex]);
  for (const gridIndex of gridIndexes) {
    masterDetails.filter(({ masterIndex }) => masterIndex === gridIndex).forEach(({ detailIndex }) => gridIndexes.add(detailIndex));
  }
  const gridDtosCurrent = [...gridDtos];
  const result = new Map<number, GridDto>();
  for (const gridIndex of content2BuildOrder(gridDtos.length, masterDetails, selectIndex)) {
    const design2Dto = design2Dtos[gridIndex];
    // The selected grid itself keeps its rows.
    if (gridIndex === selectIndex || !gridIndexes.has(gridIndex) || design2Dto === undefined) {
      continue;
    }
    // Other rows are shown: drop also the pending command, unsaved modifies and an open lookup.
    const gridDto = gridDtosCurrent[gridIndex];
    gridDtosCurrent[gridIndex] = {
      ...gridDto,
      command: undefined,
      modifies: undefined,
      planes: undefined,
      state: { ...gridDto.state, selectedRowIndex: undefined, selectedColumnName: undefined, selectedMultis: undefined, pageIndex: 0, sort: undefined, sortStack: undefined, filters: undefined, filterStacks: undefined, filterMultis: undefined },
    };
    gridDtosCurrent[gridIndex] = await gridContent2Load(request, design2Dto, masterDetails, gridIndex, gridDtosCurrent);
    result.set(gridIndex, gridDtosCurrent[gridIndex]);
  }
  return result;
}
