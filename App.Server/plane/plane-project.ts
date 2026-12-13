import { GridCommandEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { AlertEnum } from '../dto/shared/alert-dto.js';
import { alertAdd } from '../util/core/util-main.js';
import { userSessionAssert } from '../util/core/util-sector-key.js';
import { projectsLoad, projectsLoadByIds, projectsUpdate, projectsInsert, projectsDelete } from '../util/db/util-project.js';
import { userProject } from '../util/db/util-user.js';
import { projectUsersDelete, projectUsersLoad, projectUsersSave } from '../util/db/util-project-user.js';
import { ProjectDto } from '../dto/db/project-dto.js';
import { ProjectUserDto } from '../dto/db/project-user-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridFilterMultiLoad, gridPatchDeleteMulti } from '../util/core/util-grid.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';

const PROJECT_CONFIG: GridConfigDto = {
  title: 'Project',
  columns: (['name', 'description'] as const satisfies readonly (keyof ProjectDto)[]).map(
    (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
  ),
  rowButtons: [{ name: 'Switch', text: 'Switch' }],
};

const PROJECT_USER_CONFIG: GridConfigDto = {
  title: 'Project User',
  columns: (['projectName', 'email'] as const satisfies readonly (keyof ProjectUserDto)[]).map(
    (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
  ),
};

/**
 * Loads the "project" plane: the Project grid (GridPlaneDto.grids[0]) and the Project User grid (grids[1]).
 * Requires sign-in: its data is global (isProject false), so no sectorKey asserts it.
 */
export async function planeProjectLoad(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  await userSessionAssert(request);
  const grids = [await gridProjectLoad(request, gridPlaneDto.grids?.[0] ?? {}), await gridProjectUserLoad(request, gridPlaneDto.grids?.[1] ?? {})];
  return { ...gridPlaneDto, grids };
}

/**
 * Patches the "project" plane: GridCommandEnum.FilterMulti of the Project grid (GridPlaneDto.grids[0]) or the Project User grid (grids[1]) opens its Filter
 * Multi lookup; any other command (MultiClick) enables/disables the DeleteMulti button of the grid that sent it.
 */
export async function planeProjectPatch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  await userSessionAssert(request);
  const gridPatches = async (gridDto: GridDto, columns: GridConfigColumnDto[], rowsLoad: () => Promise<object[]>): Promise<GridDto> => {
    if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
      const lookupPlane = gridFilterMultiLoad(gridDto, columns, await rowsLoad());
      return { patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] };
    }
    return gridPatchDeleteMulti(request, gridDto);
  };
  const projectUserGridDto = gridPlaneDto.grids?.[1] ?? {};
  if (projectUserGridDto.command !== undefined) {
    return { ...gridPlaneDto, grids: [{}, await gridPatches(projectUserGridDto, PROJECT_USER_CONFIG.columns ?? [], () => projectUsersLoad(request))] };
  }
  return { ...gridPlaneDto, grids: [await gridPatches(gridPlaneDto.grids?.[0] ?? {}, PROJECT_CONFIG.columns ?? [], () => projectsLoad(request)), {}] };
}

/** Project grid: the ProjectDto rows (global) of the user's project users (projectsLoad) built by gridDataLoad, with a row Switch button (projectSwitch). */
async function gridProjectLoad(request: Request, gridDto: GridDto): Promise<GridDto> {
  await projectSwitch(request, gridDto);
  return gridDataLoad<ProjectDto>(
    request,
    'ProjectDto',
    gridDto,
    {
      ...PROJECT_CONFIG,
      columns: PROJECT_CONFIG.columns ?? [],
      load: () => projectsLoad(request),
      save: async (updates, inserts) => {
        await projectsUpdate(request, updates);
        await projectsInsert(request, inserts);
      },
      delete: (ids) => projectsDelete(request, ids),
    },
    false,
  );
}

/** Row Switch button (GridCommandEnum.CustomButtonClick 'Switch'): switches the user to the project of the row (by its rowKey). */
async function projectSwitch(request: Request, gridDto: GridDto): Promise<void> {
  if (gridDto.command?.commandEnum !== GridCommandEnum.CustomButtonClick || gridDto.command.customName !== 'Switch') {
    return;
  }
  const rowIndex = gridDto.command.rowIndex;
  const rowKey = rowIndex !== undefined ? gridDto.state?.rowKeys?.[rowIndex] : undefined;
  const projectName = rowKey !== undefined ? (await projectsLoadByIds(request, [rowKey]))[0]?.name : undefined;
  if (projectName !== undefined) {
    await userProject(request, projectName);
    alertAdd(request, AlertEnum.Success, `You switched to project ${projectName}!`);
  }
}

/** Project User grid: the ProjectUserDto rows (global), name built on Save by projectUsersSave, deleted by projectUsersDelete. */
async function gridProjectUserLoad(request: Request, gridDto: GridDto): Promise<GridDto> {
  return gridDataLoad<ProjectUserDto>(
    request,
    'ProjectUserDto',
    gridDto,
    {
      ...PROJECT_USER_CONFIG,
      columns: PROJECT_USER_CONFIG.columns ?? [],
      save: (updates, inserts) => projectUsersSave(request, updates, inserts),
      delete: (ids) => projectUsersDelete(request, ids),
    },
    false,
  );
}
