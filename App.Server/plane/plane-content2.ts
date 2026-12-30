import { GridCommandEnum, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { gridDynamicDataFilterMultiLoad, gridDynamicDataLoad } from './plane-dynamic.js';

/** Loads the "content2" plane: the Data grid of the "dynamic" plane (GridPlaneDto.grids[0]) with all DynamicDto rows of the project (no tableName filter). */
export async function planeContent2Load(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = await gridDynamicDataLoad(request, gridPlaneDto.grids?.[0] ?? {}, undefined);
  return { ...gridPlaneDto, grids: [gridDto] };
}

/** Patches the "content2" plane's Data grid (GridPlaneDto.grids[0]): GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column). */
export async function planeContent2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = await gridDynamicDataFilterMultiLoad(request, gridDto, undefined);
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }] };
  }
  return { ...gridPlaneDto, grids: [{}] };
}
