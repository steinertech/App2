import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { apiFetch } from './util/util-main.ts';
import { gridCommandIsReload, GRID_PLANE_INDEX_LOOKUP, GridPatchEnum, type GridDto, type GridPlaneDto, type GridStateDto } from '../../App.Server/dto/shared/grid-dto.ts';

export type { GridPlaneDto };

export type GridOverride = GridDto;

interface GridOverrideEntry {
  /** Address of the target GridDto: [gridIndex] for a root grid, or [gridIndex, planesIndex, gridIndex, ...] for one nested under GridDto.planes. */
  path: number[];
  override: GridOverride;
}

interface GridStoreValue {
  gridPlaneDto: GridPlaneDto;
  gridVersion: number;
  /** Per root grid index: increased whenever a GridPatchEnum.Grid patch replaces that grid (Grid remounts it). */
  gridReplaceCounts: number[];
  /** Per root grid index: increased whenever a reload or sort (gridCommandIsReload) sent by sendPatch (GridSettingDto.isReloadPatch) replaces that grid; like gridVersion, its inputs re-render without a remount. */
  gridReloadCounts: number[];
  /** Returns the loaded plane, or undefined if the server call failed (the store is kept as is). grids are sent as the initial grids (e.g. with GridStateDto.context). */
  load: (planeName: string, grids?: GridDto[]) => Promise<GridPlaneDto | undefined>;
  /** Returns the reloaded plane, or undefined if the server call failed (the store is kept as is). */
  sendCommand: (path: number[], override: GridOverride) => Promise<GridPlaneDto | undefined>;
  /** Posts the plane with override applied at path to /api/grid-patch and applies the returned GridDto.patches to the loaded grids (rows aren't reloaded; a GridPatchEnum.Grid patch replaces a whole root grid). override.state is also kept on the grid at path. Returns the response, or undefined if the server call failed. */
  sendPatch: (path: number[], override: GridOverride) => Promise<GridPlaneDto | undefined>;
  /** Merges state into GridDto.state of the grid at path without a server call; it is sent with the next command. */
  setState: (path: number[], state: GridStateDto) => void;
  /** Closes the plane containing the nested grid at path (sets it to null in the parent's GridDto.planes) without a server call. No-op for a root grid. */
  closePlane: (path: number[]) => void;
}

const GridStoreContext = createContext<GridStoreValue | undefined>(undefined);

function samePath(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/** Finds the GridDto at path: [gridIndex] for a root grid, or [gridIndex, planesIndex, gridIndex, ...] for one nested under GridDto.planes. */
export function resolveGrid(rootGrids: GridDto[] | undefined, path: number[]): GridDto | undefined {
  const [gridIndex, planesIndex, nestedGridIndex, ...rest] = path;
  if (gridIndex === undefined) {
    return undefined;
  }
  const grid = rootGrids?.[gridIndex];
  if (planesIndex === undefined || nestedGridIndex === undefined) {
    return grid;
  }
  return resolveGrid(grid?.planes?.[planesIndex]?.grids,[nestedGridIndex, ...rest]);
}

/** Rebuilds a GridDto for sending to the server: strips titleDebug, tables, setting and patches (the server always recomputes them; title is kept and sent back) and, recursively, applies any override addressed at this node or one nested under it. */
function buildOutgoingGrid(existingGrid: GridDto, path: number[], entries: GridOverrideEntry[]): GridDto {
  const entry = entries.find((candidate) => samePath(candidate.path, path));
  const grid: GridDto = { ...existingGrid, ...entry?.override };
  delete grid.titleDebug;
  delete grid.tables;
  delete grid.setting;
  delete grid.patches;

  if (grid.planes !== undefined) {
    grid.planes = grid.planes.map((gridPlane, planesIndex) =>
      gridPlane === null
        ? null
        : {
            ...gridPlane,
            grids: (gridPlane.grids ?? []).map((nestedGrid, gridIndex) => buildOutgoingGrid(nestedGrid, [...path, planesIndex, gridIndex], entries)),
          },
    );
  }

  return grid;
}

/**
 * Applies responseGrid.titleDebug (if set, e.g. the patch time) and responseGrid.patches to grid, then recurses into planes (the response mirrors the request's structure):
 * GridPatchEnum.Control copies isDisabled onto each GridControlDto whose name matches; GridPatchEnum.Lookup sets GridPatchDto.lookup as the only grid of grid.planes[0] (with GridPatchDto.planeName).
 */
function applyPatches(grid: GridDto, responseGrid: GridDto): void {
  if (responseGrid.titleDebug !== undefined) {
    grid.titleDebug = responseGrid.titleDebug;
  }
  for (const patch of responseGrid.patches ?? []) {
    if (patch.patchEnum === GridPatchEnum.Lookup) {
      const planes = [...(grid.planes ?? [])];
      planes[GRID_PLANE_INDEX_LOOKUP] = patch.lookup !== undefined ? { ...(patch.planeName !== undefined && { planeName: patch.planeName }), grids: [patch.lookup] } : null;
      grid.planes = planes;
      continue;
    }
    if (patch.patchEnum !== GridPatchEnum.Control) {
      continue;
    }
    for (const row of (grid.tables ?? []).flatMap((table) => table.rows ?? [])) {
      for (const cell of row.cells ?? []) {
        for (const control of cell.controls ?? []) {
          if (control.name === patch.name) {
            if (patch.isDisabled !== undefined) {
              control.isDisabled = patch.isDisabled;
            } else {
              delete control.isDisabled;
            }
          }
        }
      }
    }
  }

  (grid.planes ?? []).forEach((gridPlane, planesIndex) => {
    (gridPlane?.grids ?? []).forEach((nestedGrid, gridIndex) => {
      const nestedResponseGrid = responseGrid.planes?.[planesIndex]?.grids?.[gridIndex];
      if (nestedResponseGrid !== undefined) {
        applyPatches(nestedGrid, nestedResponseGrid);
      }
    });
  });
}

export function GridStoreProvider({ children }: { children: ReactNode }) {
  const [gridPlaneDto, setGridPlaneDto] = useState<GridPlaneDto>({});
  const [gridVersion, setGridVersion] = useState(0);
  const [gridReplaceCounts, setGridReplaceCounts] = useState<number[]>([]);
  const [gridReloadCounts, setGridReloadCounts] = useState<number[]>([]);
  const gridPlaneDtoRef = useRef<GridPlaneDto>(gridPlaneDto);
  const planeNameRef = useRef<string | undefined>(undefined);
  const overridesRef = useRef<Map<string, GridOverrideEntry>>(new Map());
  /** Increased by every load; a response requested under an older loadId (e.g. the previous page) is dropped. */
  const loadIdRef = useRef(0);

  const fetchPlane = useCallback(async (): Promise<GridPlaneDto | undefined> => {
    const entries = [...overridesRef.current.values()];
    overridesRef.current.clear();

    const grids: GridDto[] = (gridPlaneDtoRef.current.grids ?? []).map((existingGrid, gridIndex) =>
      buildOutgoingGrid(existingGrid, [gridIndex], entries),
    );

    const body: GridPlaneDto = { grids };
    if (planeNameRef.current !== undefined) {
      body.planeName = planeNameRef.current;
    }

    const loadId = loadIdRef.current;
    const data = await apiFetch<GridPlaneDto>('grid-load', body);
    // Stale response (another plane was loaded meanwhile): drop it.
    if (loadId !== loadIdRef.current) {
      return undefined;
    }
    // Error (e.g. not signed in): apiFetch already shows the alert; keep the store as is.
    if (data === undefined) {
      return undefined;
    }
    gridPlaneDtoRef.current = data;
    setGridPlaneDto(data);
    setGridVersion((version) => version + 1);
    return data;
  }, []);

  const load = useCallback(
    (planeName: string, grids?: GridDto[]): Promise<GridPlaneDto | undefined> => {
      loadIdRef.current += 1;
      planeNameRef.current = planeName;
      gridPlaneDtoRef.current = grids !== undefined ? { grids } : {};
      // Clear the rendered grids right away, so the previous page's data isn't shown until the server responds.
      setGridPlaneDto(gridPlaneDtoRef.current);
      overridesRef.current.clear();
      return fetchPlane();
    },
    [fetchPlane],
  );

  const sendCommand = useCallback(
    (path: number[], override: GridOverride): Promise<GridPlaneDto | undefined> => {
      overridesRef.current.set(path.join(':'), { path, override });
      return fetchPlane();
    },
    [fetchPlane],
  );

  const setState = useCallback((path: number[], state: GridStateDto): void => {
    const targetGrid = resolveGrid(gridPlaneDtoRef.current.grids, path);
    if (targetGrid === undefined) {
      return;
    }
    targetGrid.state = { ...targetGrid.state, ...state };
    gridPlaneDtoRef.current = { ...gridPlaneDtoRef.current };
    setGridPlaneDto(gridPlaneDtoRef.current);
  }, []);

  const sendPatch = useCallback(async (path: number[], override: GridOverride): Promise<GridPlaneDto | undefined> => {
    // Keep the new state (e.g. selectedMultis) on the loaded grid so later commands like Reload or Save send it too.
    if (override.state !== undefined) {
      setState(path, override.state);
    }

    const entries: GridOverrideEntry[] = [{ path, override }];
    const grids: GridDto[] = (gridPlaneDtoRef.current.grids ?? []).map((existingGrid, gridIndex) =>
      buildOutgoingGrid(existingGrid, [gridIndex], entries),
    );

    const body: GridPlaneDto = { grids };
    if (planeNameRef.current !== undefined) {
      body.planeName = planeNameRef.current;
    }

    const loadId = loadIdRef.current;
    const data = await apiFetch<GridPlaneDto>('grid-patch', body);
    if (data === undefined || loadId !== loadIdRef.current) {
      return undefined;
    }

    // Patch the loaded grids in place; gridVersion is left as is so unsaved input text isn't reset.
    // A GridPatchEnum.Grid patch instead replaces (or adds, or with grid undefined removes) the whole grid at its index.
    // A reload or sort of its own grid (GridSettingDto.isReloadPatch) only re-renders it like sendCommand does (no remount, so e.g. the search input keeps focus).
    const patchedGrids: (GridDto | undefined)[] = [...(gridPlaneDtoRef.current.grids ?? [])];
    const replacedGridIndexes: number[] = [];
    const reloadedGridIndexes: number[] = [];
    const isReload = gridCommandIsReload(override.command?.commandEnum);
    (data.grids ?? []).forEach((responseGrid, gridIndex) => {
      const gridPatch = responseGrid.patches?.find((patch) => patch.patchEnum === GridPatchEnum.Grid);
      if (gridPatch !== undefined) {
        patchedGrids[gridIndex] = gridPatch.grid;
        (isReload && gridIndex === path[0] && gridPatch.grid !== undefined ? reloadedGridIndexes : replacedGridIndexes).push(gridIndex);
        return;
      }
      const grid = patchedGrids[gridIndex];
      if (grid !== undefined) {
        applyPatches(grid, responseGrid);
      }
    });
    gridPlaneDtoRef.current = { ...gridPlaneDtoRef.current, grids: patchedGrids.filter((grid): grid is GridDto => grid !== undefined) };
    setGridPlaneDto(gridPlaneDtoRef.current);
    if (replacedGridIndexes.length > 0) {
      setGridReplaceCounts((counts) => {
        const next = [...counts];
        replacedGridIndexes.forEach((gridIndex) => (next[gridIndex] = (next[gridIndex] ?? 0) + 1));
        return next;
      });
    }
    if (reloadedGridIndexes.length > 0) {
      setGridReloadCounts((counts) => {
        const next = [...counts];
        reloadedGridIndexes.forEach((gridIndex) => (next[gridIndex] = (next[gridIndex] ?? 0) + 1));
        return next;
      });
    }

    return data;
  }, [setState]);

  const closePlane = useCallback((path: number[]): void => {
    const planesIndex = path[path.length - 2];
    const parentGrid = resolveGrid(gridPlaneDtoRef.current.grids, path.slice(0, -2));
    if (planesIndex === undefined || parentGrid?.planes?.[planesIndex] === undefined) {
      return;
    }
    parentGrid.planes = parentGrid.planes.map((gridPlane, index) => (index === planesIndex ? null : gridPlane));
    gridPlaneDtoRef.current = { ...gridPlaneDtoRef.current };
    setGridPlaneDto(gridPlaneDtoRef.current);
  }, []);

  return <GridStoreContext.Provider value={{ gridPlaneDto, gridVersion, gridReplaceCounts, gridReloadCounts, load, sendCommand, sendPatch, setState, closePlane }}>{children}</GridStoreContext.Provider>;
}

export function useGridStore(): GridStoreValue {
  const store = useContext(GridStoreContext);
  if (store === undefined) {
    throw new Error('useGridStore must be used within a GridStoreProvider');
  }
  return store;
}
