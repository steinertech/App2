import { GridCommandEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { AlertEnum } from '../dto/shared/alert-dto.js';
import { alertAdd } from '../util/core/util-main.js';
import { userSessionAssert } from '../util/core/util-sector-key.js';
import { projectsLoad, projectsUpdate, projectsInsert, projectsDelete } from '../util/db/util-project.js';
import { userProject } from '../util/db/util-user.js';
import { projectUsersDelete, projectUsersLoadByProjectName, projectUsersSave } from '../util/db/util-project-user.js';
import { ProjectDto } from '../dto/db/project-dto.js';
import { ProjectUserDto } from '../dto/db/project-user-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridDetailReset, gridHasCommand, gridPatchDeleteMulti } from '../util/core/util-grid.js';
import { gridFilterMultiLoad } from '../util/core/util-grid-lookup.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';

const PROJECT_CONFIG: GridConfigDto = {
  title: 'Project',
  columns: (['name', 'description'] as const satisfies readonly (keyof ProjectDto)[]).map(
    (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
  ),
  rowButtons: [{ name: 'Switch', text: 'Switch' }],
  setting: { isSelectPatch: true },
};

// Detail grid of the Project grid: its projectName is the selected project's, so it is not a column.
const PROJECT_USER_CONFIG: GridConfigDto = {
  title: 'Project User',
  columns: (['email'] as const satisfies readonly (keyof ProjectUserDto)[]).map(
    (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
  ),
};

/**
 * Loads the "project" plane: the Project grid (GridPlaneDto.grids[0]) and its detail Project User grid (grids[1], the project users of the selected project).
 * Requires sign-in: its data is global (isProject false), so no sectorKey asserts it.
 */
export async function planeProjectLoad(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  await userSessionAssert(request);
  const projectGridDtoIn = gridPlaneDto.grids?.[0] ?? {};
  const projectUserGridDtoIn = gridPlaneDto.grids?.[1] ?? {};
  if (!gridHasCommand(projectUserGridDtoIn)) {
    // The Project User grid depends on the reloaded Project grid's selected row, so it is built afterwards.
    const projectGridDto = await gridProjectLoad(request, projectGridDtoIn);
    return { ...gridPlaneDto, grids: [projectGridDto, await gridProjectUserLoad(request, projectUserGridDtoIn, await projectSelectedName(request, projectGridDto))] };
  }

  // A command of the Project User grid (e.g. Save, or Yes of its Delete confirmation) applies to the project it showed and runs first: the selection is by rowIndex,
  // so it can be another project once the Project grid is reloaded.
  const projectNameIn = await projectSelectedName(request, projectGridDtoIn);
  const projectUserGridDto = await gridProjectUserLoad(request, projectUserGridDtoIn, projectNameIn);
  const projectGridDto = await gridProjectLoad(request, projectGridDtoIn);
  const projectName = await projectSelectedName(request, projectGridDto);
  return {
    ...gridPlaneDto,
    grids: [projectGridDto, projectName === projectNameIn ? projectUserGridDto : await gridProjectUserLoad(request, gridDetailReset(projectUserGridDtoIn), projectName)],
  };
}

/** The name of the Project grid's selected project (its rowKey is the _id), or undefined if none is selected or the user is not one of its project users. */
async function projectSelectedName(request: Request, gridDto: GridDto): Promise<string | undefined> {
  const selected = gridDto.state?.selectedRowIndex;
  const rowKey = selected !== undefined ? gridDto.state?.rowKeys?.[selected] : undefined;
  if (rowKey === undefined) {
    return undefined;
  }
  // projectsLoad, not projectsLoadByIds: the rowKey comes from App.Web, so only the user's own projects count.
  return (await projectsLoad(request)).find((dto) => dto._id?.toHexString() === rowKey)?.name;
}

/**
 * Patches the "project" plane: GridCommandEnum.Select of the Project grid (GridPlaneDto.grids[0], isSelectPatch) replaces the Project User grid (grids[1]) with
 * the project users of the newly selected project; GridCommandEnum.FilterMulti of either grid opens its Filter Multi lookup; any other command (SelectMulti)
 * enables/disables the DeleteMulti button of the grid that sent it.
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
  const projectGridDto = gridPlaneDto.grids?.[0] ?? {};
  const projectUserGridDto = gridPlaneDto.grids?.[1] ?? {};
  // The incoming state of the Project grid carries its selected row and the rowKeys of the loaded rows.
  const projectName = await projectSelectedName(request, projectGridDto);
  if (projectUserGridDto.command !== undefined) {
    return {
      ...gridPlaneDto,
      grids: [{}, await gridPatches(projectUserGridDto, PROJECT_USER_CONFIG.columns ?? [], () => projectUsersLoadBySelected(request, projectName))],
    };
  }
  if (projectGridDto.command?.commandEnum === GridCommandEnum.Select) {
    const grid = await gridProjectUserLoad(request, gridDetailReset(projectUserGridDto), projectName);
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Grid, grid } satisfies GridPatchDto] }] };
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

/** Row Switch button (GridCommandEnum.Control 'Switch'): switches the user to the project of the row (by its rowKey). Membership check: only a project of the user's own projectsLoad (rowKeys come from App.Web, so may be tampered with); throws otherwise. */
async function projectSwitch(request: Request, gridDto: GridDto): Promise<void> {
  if (gridDto.command?.commandEnum !== GridCommandEnum.Control || gridDto.command.controlName !== 'Switch') {
    return;
  }
  const rowIndex = gridDto.command.rowIndex;
  const rowKey = rowIndex !== undefined ? gridDto.state?.rowKeys?.[rowIndex] : undefined;
  if (rowKey === undefined) {
    return;
  }
  const projectName = (await projectsLoad(request)).find((dto) => dto._id?.toString() === rowKey)?.name;
  if (projectName === undefined) {
    throw new Error('User has no access to project!');
  }
  await userProject(request, projectName);
  alertAdd(request, AlertEnum.Success, `You switched to project ${projectName}!`);
}

/** The project users of projectName (the Project grid's selected project); none if undefined. */
async function projectUsersLoadBySelected(request: Request, projectName: string | undefined): Promise<ProjectUserDto[]> {
  return projectName !== undefined ? projectUsersLoadByProjectName(request, projectName) : [];
}

/**
 * Project User grid, detail of the Project grid: the ProjectUserDto rows (global) of projectName (the selected project; no rows if undefined), new rows saved
 * with it as projectName, name built on Save by projectUsersSave, deleted by projectUsersDelete.
 */
async function gridProjectUserLoad(request: Request, gridDto: GridDto, projectName: string | undefined): Promise<GridDto> {
  return gridDataLoad<ProjectUserDto>(
    request,
    'ProjectUserDto',
    gridDto,
    {
      ...PROJECT_USER_CONFIG,
      columns: PROJECT_USER_CONFIG.columns ?? [],
      load: () => projectUsersLoadBySelected(request, projectName),
      save: async (updates, inserts) => {
        if (inserts.length > 0 && projectName === undefined) {
          throw new Error('Select a project to add project users to!');
        }
        await projectUsersSave(request, updates, inserts.map((dto) => ({ ...dto, projectName })));
      },
      delete: (ids) => projectUsersDelete(request, ids),
    },
    false,
  );
}
