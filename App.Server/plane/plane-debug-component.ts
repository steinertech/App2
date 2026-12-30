import { gridCommandIsReload, GridCommandEnum, GridDto, GridLayoutEnum, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { debugComponentLoad, debugComponentLoadByIds } from '../util/db/util-debug.js';
import { DebugComponentDto } from '../dto/db/debug-component-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridPatchDeleteMulti } from '../util/core/util-grid.js';
import { gridColumnChooserLoad, gridFilterMultiLoad } from '../util/core/util-grid-lookup.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';

const DEBUG_COMPONENT_CONFIG: GridConfigDto = {
  title: 'Debug Component',
  columns: [
    ...(['name', 'text'] as const satisfies readonly (keyof DebugComponentDto)[]).map(
      (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
    ),
    // Dynamic columns: not declared in DebugComponentDto, read and written directly as row.myDynamic and row.myProp.
    { columnName: 'myDynamic', typeEnum: GridConfigTypeEnum.Text },
    { columnName: 'myProp', typeEnum: GridConfigTypeEnum.Text },
  ],
  isColumnChooser: true,
  setting: { isSelectPatch: true },
};

// Detail grid of the Debug Component grid: only columns myDynamic and myProp of its selected DebugComponentDto row, one below the other (Stack). Only edit and Save, with the stackbar (search, sort): no toolbar, New and Delete.
const DEBUG_COMPONENT_PROPERTY_CONFIG: GridConfigDto = {
  title: 'Debug Component Property',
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
 * Loads the "debugComponent" plane: the Debug Component grid (GridPlaneDto.grids[0]) and its detail Debug Component Property grid (grids[1], the selected row),
 * project scope (requires sign-in and a selected project).
 */
export async function planeDebugComponentLoad(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDtoIn = gridPlaneDto.grids?.[0] ?? {};
  const propertyGridDtoIn = gridPlaneDto.grids?.[1] ?? {};
  const rowKeyIn = debugComponentSelectedRowKey(gridDtoIn);
  // A command of the Debug Component Property grid (e.g. Save) applies to the row it showed and runs first, so the Debug Component grid shows its result.
  const propertyGridDto = propertyGridDtoIn.command !== undefined ? await gridDebugComponentPropertyLoad(request, propertyGridDtoIn, rowKeyIn) : undefined;

  const gridDto = await gridDebugComponentLoad(request, gridDtoIn);

  // The Debug Component Property grid depends on the reloaded Debug Component grid's selected row: (re)built if not yet done or if another row is selected now
  // (e.g. the saved row moved by the Debug Component grid's sort or filter).
  const rowKey = debugComponentSelectedRowKey(gridDto);
  const isPropertyLoaded = propertyGridDto !== undefined && rowKey === rowKeyIn;
  return { ...gridPlaneDto, grids: [gridDto, isPropertyLoaded ? propertyGridDto : await gridDebugComponentPropertyLoad(request, {}, rowKey)] };
}

/** The rowKey (_id) of the Debug Component grid's selected row, or undefined if none is selected. */
function debugComponentSelectedRowKey(gridDto: GridDto): string | undefined {
  const selected = gridDto.state?.selectedRowIndex;
  return selected !== undefined ? gridDto.state?.rowKeys?.[selected] : undefined;
}

async function gridDebugComponentLoad(request: Request, gridDto: GridDto): Promise<GridDto> {
  return gridDataLoad<DebugComponentDto>(request, 'DebugComponentDto', gridDto, { ...DEBUG_COMPONENT_CONFIG, columns: DEBUG_COMPONENT_CONFIG.columns ?? [] });
}

/**
 * Debug Component Property grid, detail of the Debug Component grid: the DebugComponentDto of rowKey (its selected row; no rows if undefined) with only columns myDynamic and myProp, also if hidden
 * by the Column Chooser. Save updates only this row.
 */
async function gridDebugComponentPropertyLoad(request: Request, gridDto: GridDto, rowKey: string | undefined): Promise<GridDto> {
  return gridDataLoad<DebugComponentDto>(request, 'DebugComponentDto', gridDto, {
    ...DEBUG_COMPONENT_PROPERTY_CONFIG,
    columns: DEBUG_COMPONENT_PROPERTY_CONFIG.columns ?? [],
    load: async () => (rowKey !== undefined ? debugComponentLoadByIds(request, [rowKey]) : []),
  });
}

/**
 * Patches the "debugComponent" plane's Debug Component grid (GridPlaneDto.grids[0]): GridCommandEnum.Select (isSelectPatch) replaces the Debug Component Property grid (grids[1]) with
 * the newly selected row, GridCommandEnum.ColumnChooser opens the Column Chooser lookup,
 * GridCommandEnum.FilterMulti the Filter Multi lookup (distinct texts of its column); any other command (SelectMulti) enables/disables the DeleteMulti button.
 * A reload or sort (gridCommandIsReload) of the Debug Component Property grid (isReloadPatch) rebuilds only that grid.
 */
export async function planeDebugComponentPatch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  const propertyGridDto = gridPlaneDto.grids?.[1] ?? {};
  // Reload or sort of the Debug Component Property grid (GridSettingDto.isReloadPatch): no other grid depends on it, so only it is rebuilt.
  if (gridCommandIsReload(propertyGridDto.command?.commandEnum)) {
    const grid = await gridDebugComponentPropertyLoad(request, propertyGridDto, debugComponentSelectedRowKey(gridDto));
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.Select) {
    // The incoming state carries the selected row and the rowKeys of the loaded rows.
    const grid = await gridDebugComponentPropertyLoad(request, {}, debugComponentSelectedRowKey(gridDto));
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.ColumnChooser) {
    const lookupPlane = gridColumnChooserLoad(gridDto, DEBUG_COMPONENT_CONFIG.columns ?? []);
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }, {}] };
  }
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(gridDto, DEBUG_COMPONENT_CONFIG.columns ?? [], await debugComponentLoad(request));
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }, {}] };
  }
  return { ...gridPlaneDto, grids: [await gridPatchDeleteMulti(request, gridDto), {}] };
}
