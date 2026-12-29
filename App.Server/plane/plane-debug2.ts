import { gridCommandIsReload, GridCommandEnum, GridDto, GridLayoutEnum, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { debug2Load, debug2LoadByIds } from '../util/db/util-debug.js';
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
  setting: { isSelectPatch: true },
};

// Detail grid of the Debug2 Data grid: only columns myDynamic and myProp of its selected Debug2Dto row, one below the other (Stack). Only edit and Save, with the stackbar (search, sort): no toolbar, New and Delete.
const DEBUG2_PROPERTY_CONFIG: GridConfigDto = {
  title: 'Debug2 Property',
  columns: [
    { columnName: 'myDynamic', typeEnum: GridConfigTypeEnum.Text },
    { columnName: 'myProp', typeEnum: GridConfigTypeEnum.Text },
  ],
  layoutEnum: GridLayoutEnum.Stack,
  isDeleteHide: true,
  isToolbarHide: true,
  setting: { isNewHide: true, isReloadPatch: true },
};

/**
 * Loads the "debug2" plane: the Debug2 Data grid (GridPlaneDto.grids[0]) and its detail Debug2 Property grid (grids[1], the selected row),
 * project scope (requires sign-in and a selected project).
 */
export async function planeDebug2Load(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDtoIn = gridPlaneDto.grids?.[0] ?? {};
  const propertyGridDtoIn = gridPlaneDto.grids?.[1] ?? {};
  const rowKeyIn = debug2SelectedRowKey(gridDtoIn);
  // A command of the Debug2 Property grid (e.g. Save) applies to the row it showed and runs first, so the Debug2 Data grid shows its result.
  const propertyGridDto = propertyGridDtoIn.command !== undefined ? await gridDebug2PropertyLoad(request, propertyGridDtoIn, rowKeyIn) : undefined;

  const gridDto = await gridDebug2Load(request, gridDtoIn);

  // The Debug2 Property grid depends on the reloaded Debug2 Data grid's selected row: (re)built if not yet done or if another row is selected now
  // (e.g. the saved row moved by the Debug2 Data grid's sort or filter).
  const rowKey = debug2SelectedRowKey(gridDto);
  const isPropertyLoaded = propertyGridDto !== undefined && rowKey === rowKeyIn;
  return { ...gridPlaneDto, grids: [gridDto, isPropertyLoaded ? propertyGridDto : await gridDebug2PropertyLoad(request, {}, rowKey)] };
}

/** The rowKey (_id) of the Debug2 Data grid's selected row, or undefined if none is selected. */
function debug2SelectedRowKey(gridDto: GridDto): string | undefined {
  const selected = gridDto.state?.selectedRowIndex;
  return selected !== undefined ? gridDto.state?.rowKeys?.[selected] : undefined;
}

async function gridDebug2Load(request: Request, gridDto: GridDto): Promise<GridDto> {
  return gridDataLoad<Debug2Dto>(request, 'Debug2Dto', gridDto, { ...DEBUG2_CONFIG, columns: DEBUG2_CONFIG.columns ?? [] });
}

/**
 * Debug2 Property grid, detail of the Debug2 Data grid: the Debug2Dto of rowKey (its selected row; no rows if undefined) with only columns myDynamic and myProp, also if hidden
 * by the Column Chooser. Save updates only this row.
 */
async function gridDebug2PropertyLoad(request: Request, gridDto: GridDto, rowKey: string | undefined): Promise<GridDto> {
  return gridDataLoad<Debug2Dto>(request, 'Debug2Dto', gridDto, {
    ...DEBUG2_PROPERTY_CONFIG,
    columns: DEBUG2_PROPERTY_CONFIG.columns ?? [],
    load: async () => (rowKey !== undefined ? debug2LoadByIds(request, [rowKey]) : []),
  });
}

/**
 * Patches the "debug2" plane's Debug2 Data grid (GridPlaneDto.grids[0]): GridCommandEnum.Select (isSelectPatch) replaces the Debug2 Property grid (grids[1]) with
 * the newly selected row, GridCommandEnum.ColumnChooser opens the Column Chooser lookup,
 * GridCommandEnum.FilterMulti the Filter Multi lookup (distinct texts of its column); any other command (SelectMulti) enables/disables the DeleteMulti button.
 * A reload or sort (gridCommandIsReload) of the Debug2 Property grid (isReloadPatch) rebuilds only that grid.
 */
export async function planeDebug2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  const propertyGridDto = gridPlaneDto.grids?.[1] ?? {};
  // Reload or sort of the Debug2 Property grid (GridSettingDto.isReloadPatch): no other grid depends on it, so only it is rebuilt.
  if (gridCommandIsReload(propertyGridDto.command?.commandEnum)) {
    const grid = await gridDebug2PropertyLoad(request, propertyGridDto, debug2SelectedRowKey(gridDto));
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.Select) {
    // The incoming state carries the selected row and the rowKeys of the loaded rows.
    const grid = await gridDebug2PropertyLoad(request, {}, debug2SelectedRowKey(gridDto));
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.ColumnChooser) {
    const lookupPlane = gridColumnChooserLoad(gridDto, DEBUG2_CONFIG.columns ?? []);
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }, {}] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(gridDto, DEBUG2_CONFIG.columns ?? [], await debug2Load(request));
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }, {}] };
  }
  return { ...gridPlaneDto, grids: [await gridPatchDeleteMulti(request, gridDto), {}] };
}
