import { GridCommandEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { debug2Load } from '../util/db/util-debug.js';
import { Debug2Dto } from '../dto/db/debug2-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridPatchDeleteMulti } from '../util/core/util-grid.js';
import { gridColumnChooserLoad, gridFilterMultiLoad } from '../util/core/util-grid-lookup.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';

const DEBUG2_CONFIG: GridConfigDto = {
  title: 'Debug2 Data',
  columns: [
    ...(['name', 'text'] as const satisfies readonly (keyof Debug2Dto)[]).map(
      (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
    ),
    // Dynamic columns: not declared in Debug2Dto, read and written directly as row.myDynamic and row.myProp.
    { columnName: 'myDynamic', typeEnum: GridConfigTypeEnum.Text },
    { columnName: 'myProp', typeEnum: GridConfigTypeEnum.Text },
  ],
  isColumnChooser: true,
};

/** Loads the "debug2" plane: the Debug2 grid (GridPlaneDto.grids[0]), project scope (requires sign-in and a selected project). */
export async function planeDebug2Load(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = await gridDebug2Load(request, gridPlaneDto.grids?.[0] ?? {});
  return { ...gridPlaneDto, grids: [gridDto] };
}

async function gridDebug2Load(request: Request, gridDto: GridDto): Promise<GridDto> {
  return gridDataLoad<Debug2Dto>(request, 'Debug2Dto', gridDto, { ...DEBUG2_CONFIG, columns: DEBUG2_CONFIG.columns ?? [] });
}

/**
 * Patches the "debug2" plane's Debug2 grid (GridPlaneDto.grids[0]): GridCommandEnum.ColumnChooser opens the Column Chooser lookup,
 * GridCommandEnum.FilterMulti the Filter Multi lookup (distinct texts of its column); any other command (SelectMulti) enables/disables the DeleteMulti button.
 */
export async function planeDebug2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  if (gridDto.command?.commandEnum === GridCommandEnum.ColumnChooser) {
    const lookupPlane = gridColumnChooserLoad(gridDto, DEBUG2_CONFIG.columns ?? []);
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(gridDto, DEBUG2_CONFIG.columns ?? [], await debug2Load(request));
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }] };
  }
  return { ...gridPlaneDto, grids: [await gridPatchDeleteMulti(request, gridDto)] };
}
