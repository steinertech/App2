import { GridCommandEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { GridConfigDto, GridConfigTypeEnum } from '../dto/grid-config-dto.js';
import { Design2BandEnum, Design2Dto } from '../dto/db/design2-dto.js';
import { design2Load, design2LoadByIds } from '../util/db/util-design2.js';
import { gridFspCompare } from '../util/core/util-grid.js';
import { gridRender } from '../util/core/util-grid-render.js';
import { gridDynamicDataFilterMultiLoad, gridDynamicDataLoad } from './plane-dynamic.js';

/** Grid of a row without data (see design2IsData): only its title. */
const CONTENT2_NO_DATA_CONFIG: GridConfigDto = { title: 'No Data', isToolbarHide: true, isNavigatorHide: true, isFilterSortHide: true, isDeleteHide: true };

/** GridStateDto.context key holding the _id (ObjectId hex) of the Design2Dto a "content2" grid is built from, so a grid keeps its state if the Design2Dto rows change. */
const CONTENT2_CONTEXT_DESIGN2_ID = 'design2Id';

/** Returns the _id (ObjectId hex) of the Design2Dto gridDto is built from, or undefined if missing. */
function gridContent2Design2Id(gridDto: GridDto): string | undefined {
  const id = gridDto.state?.context?.[CONTENT2_CONTEXT_DESIGN2_ID];
  return typeof id === 'string' ? id : undefined;
}

/** Whether the row's grid loads data: not for a Header row, nor for a Table row without tableName or a Form row without formTableName. */
function design2IsData(design2Dto: Design2Dto): boolean {
  switch (design2Dto.bandEnum) {
    case Design2BandEnum.Header:
      return false;
    case Design2BandEnum.Table:
      return !!design2Dto.tableName;
    case Design2BandEnum.Form:
      return !!design2Dto.formTableName;
    default:
      return true;
  }
}

/** Returns the table name of a Table or Form row, or undefined if empty (no data, see design2IsData) or for another bandEnum (all DynamicDto rows, except Header). */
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

/** Returns the title property of the row's bandEnum, its bandName if empty. */
function design2Title(design2Dto: Design2Dto): string | undefined {
  const titles: Partial<Record<Design2BandEnum, string>> = {
    [Design2BandEnum.Header]: design2Dto.headerTitle,
    [Design2BandEnum.Table]: design2Dto.tableTitle,
    [Design2BandEnum.Form]: design2Dto.formTitle,
  };
  return titles[design2Dto.bandEnum ?? Design2BandEnum.None] || design2Dto.bandName;
}

/**
 * Loads the "content2" plane: one Data grid of the "dynamic" plane per Design2Dto row of the project (any bandEnum), ordered by sort (rows without sort last), with the
 * DynamicDto rows of its table (design2TableName) and titled by design2Title. A grid without data (design2IsData) shows only its title. An incoming grid is matched to its row by GridStateDto.context, not by its index.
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
    const grid = design2IsData(design2Dto)
      ? await gridDynamicDataLoad(request, gridDto, design2TableName(design2Dto))
      : gridRender({ state: { context: gridDto.state?.context } }, [], [], {}, new Set(), CONTENT2_NO_DATA_CONFIG);
    grids[gridIndex] = { ...grid, title: design2Title(design2Dto) };
  }
  return { ...gridPlaneDto, grids };
}

/** Patches the "content2" plane's Data grids: GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column) of the grid that sent it. */
export async function planeContent2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const grids: GridDto[] = [];
  for (const gridDto of gridPlaneDto.grids ?? []) {
    const id = gridContent2Design2Id(gridDto);
    const [design2Dto] = gridDto.command?.commandEnum === GridCommandEnum.FilterMulti && id !== undefined ? await design2LoadByIds(request, [id]) : [];
    if (design2Dto === undefined || !design2IsData(design2Dto)) {
      grids.push({});
      continue;
    }
    const lookupPlane = await gridDynamicDataFilterMultiLoad(request, gridDto, design2TableName(design2Dto));
    grids.push({ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] });
  }
  return { ...gridPlaneDto, grids };
}
