import { GridCommandEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { GridConfigDto, GridConfigTypeEnum } from '../dto/grid-config-dto.js';
import { DynamicDto } from '../dto/db/dynamic-dto.js';
import { Design2BandEnum, Design2Dto } from '../dto/db/design2-dto.js';
import { design2Load, design2LoadByIds } from '../util/db/util-design2.js';
import { gridFspCompare } from '../util/core/util-grid.js';
import { gridRender } from '../util/core/util-grid-render.js';
import { gridDynamicDataColumnChooserLoad, gridDynamicDataFilterMultiLoad, gridDynamicDataLoad } from './plane-dynamic.js';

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

/** Returns the columns not shown in the row's grid: tableName for a Table row, since all its rows have the same one (still set on inserted rows). */
function design2HiddenColumnNames(design2Dto: Design2Dto): string[] {
  return design2Dto.bandEnum === Design2BandEnum.Table ? ['tableName' satisfies keyof DynamicDto] : [];
}

/** Returns the title property of the row's bandEnum (for a Table or Form row its table name if empty, see design2TableName), its bandName if empty. */
function design2Title(design2Dto: Design2Dto): string | undefined {
  const titles: Partial<Record<Design2BandEnum, string>> = {
    [Design2BandEnum.Header]: design2Dto.headerTitle,
    [Design2BandEnum.Table]: design2Dto.tableTitle,
    [Design2BandEnum.Form]: design2Dto.formTitle,
  };
  return titles[design2Dto.bandEnum ?? Design2BandEnum.None] || design2TableName(design2Dto) || design2Dto.bandName;
}

/**
 * Loads the "content2" plane: one Data grid of the "dynamic" plane per Design2Dto row of the project (any bandEnum), ordered by sort (rows without sort last), with the
 * DynamicDto rows of its table (design2TableName) and titled by design2Title. A row without table name loads no data and shows only its title. An incoming grid is matched to its row by GridStateDto.context, not by its index.
 */
export async function planeContent2Load(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const design2Dtos = (await design2Load(request)).sort((a, b) => gridFspCompare(a.sort, b.sort, GridConfigTypeEnum.Number, 1));
  const items = design2Dtos.map((design2Dto) => {
    const id = design2Dto._id?.toHexString();
    const gridDto: GridDto = gridPlaneDto.grids?.find((gridDto) => gridContent2Design2Id(gridDto) === id) ?? { state: { context: { [CONTENT2_CONTEXT_DESIGN2_ID]: id } } };
    return { design2Dto, gridDto };
  });

  // The grid with a command first: its Save can change the rows of the other grids.
  const buildOrder = [...items.keys()].sort((a, b) => Number(items[b].gridDto.command !== undefined) - Number(items[a].gridDto.command !== undefined));
  const grids: GridDto[] = [];
  for (const gridIndex of buildOrder) {
    const { design2Dto, gridDto } = items[gridIndex];
    // No data: only the context is kept, not e.g. an open lookup or unsaved modifies from before the Design2Dto row changed.
    const tableName = design2TableName(design2Dto);
    const grid = tableName !== undefined
      ? await gridDynamicDataLoad(request, gridDto, tableName, undefined, undefined, design2Dto.bandEnum === Design2BandEnum.Table, design2HiddenColumnNames(design2Dto))
      : gridRender({ state: { context: gridDto.state?.context } }, [], [], {}, new Set(), CONTENT2_NO_DATA_CONFIG);
    grids[gridIndex] = { ...grid, title: design2Title(design2Dto) };
  }
  return { ...gridPlaneDto, grids };
}

/**
 * Patches the "content2" plane's Data grids: GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column) and, for a Table row,
 * GridCommandEnum.ColumnChooser the Column Chooser lookup of the grid that sent it.
 */
export async function planeContent2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const grids: GridDto[] = [];
  for (const gridDto of gridPlaneDto.grids ?? []) {
    const id = gridContent2Design2Id(gridDto);
    const commandEnum = gridDto.command?.commandEnum;
    const isColumnChooser = commandEnum === GridCommandEnum.ColumnChooser;
    const [design2Dto] = (commandEnum === GridCommandEnum.FilterMulti || isColumnChooser) && id !== undefined ? await design2LoadByIds(request, [id]) : [];
    const tableName = design2Dto && design2TableName(design2Dto);
    if (tableName === undefined || (isColumnChooser && design2Dto.bandEnum !== Design2BandEnum.Table)) {
      grids.push({});
      continue;
    }
    const hiddenColumnNames = design2HiddenColumnNames(design2Dto);
    const lookupPlane = isColumnChooser
      ? await gridDynamicDataColumnChooserLoad(request, gridDto, tableName, hiddenColumnNames)
      : await gridDynamicDataFilterMultiLoad(request, gridDto, tableName, undefined, hiddenColumnNames);
    grids.push({ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] });
  }
  return { ...gridPlaneDto, grids };
}
