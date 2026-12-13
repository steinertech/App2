import { GridCellDto, GridCellEnum, GridCommandEnum, GridCustomDto, GridCustomEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto, GridRowDto } from '../dto/shared/grid-dto.js';
import { AlertEnum } from '../dto/shared/alert-dto.js';
import { alertAdd } from '../util/core/util-main.js';
import { userSessionAssert } from '../util/core/util-sector-key.js';
import { projectsLoad, projectsLoadByIds, projectsUpdate, projectsInsert, projectsDelete } from '../util/db/util-project.js';
import { userProject } from '../util/db/util-user.js';
import { projectUsersDelete, projectUsersLoad, projectUsersSave } from '../util/db/util-project-user.js';
import { ProjectDto } from '../dto/db/project-dto.js';
import { ProjectUserDto } from '../dto/db/project-user-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridBarRow, gridCellText, gridColumns, gridFilterMultiLoad, gridFindRow, gridFsp, gridHeaderCell, gridIsAnySelectedMulti, gridPatchDeleteMulti, gridTables } from '../util/core/util-grid.js';
import { gridDataDelete, gridDataLoad, gridDataNew, gridDataSaveInsert, gridDataSaveUpdate } from '../util/core/util-grid-data.js';

const PROJECT_CONFIG: GridConfigDto = {
  title: 'Project Data',
  columns: (['name', 'description'] as const satisfies readonly (keyof ProjectDto)[]).map(
    (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
  ),
  setting: { isSelectMultiPatch: true },
};

const PROJECT_USER_CONFIG: GridConfigDto = {
  title: 'Project User',
  columns: (['projectName', 'email'] as const satisfies readonly (keyof ProjectUserDto)[]).map(
    (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
  ),
};

/**
 * Loads the "project" plane: the project grid (GridPlaneDto.grids[0]) and the Project User grid (grids[1]).
 * Requires sign-in: its data is global (isProject false), so no sectorKey asserts it.
 */
export async function planeProjectLoad(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  await userSessionAssert(request);
  const grids = [await gridProjectLoadGrid(request, gridPlaneDto.grids?.[0] ?? {}), await gridProjectUserLoad(request, gridPlaneDto.grids?.[1] ?? {})];
  return { ...gridPlaneDto, grids };
}

/**
 * Patches the "project" plane: GridCommandEnum.FilterMulti of the Project User grid (GridPlaneDto.grids[1]) opens its Filter Multi lookup; any other command
 * (MultiClick) enables/disables the DeleteMulti button of the grid that sent it.
 */
export async function planeProjectPatch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  await userSessionAssert(request);
  const projectUserGridDto = gridPlaneDto.grids?.[1] ?? {};
  if (projectUserGridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(projectUserGridDto, PROJECT_USER_CONFIG.columns ?? [], await projectUsersLoad(request));
    return { ...gridPlaneDto, grids: [{}, { patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }] };
  }
  if (projectUserGridDto.command !== undefined) {
    return { ...gridPlaneDto, grids: [{}, await gridPatchDeleteMulti(request, projectUserGridDto)] };
  }
  return { ...gridPlaneDto, grids: [await gridPatchDeleteMulti(request, gridPlaneDto.grids?.[0] ?? {}), {}] };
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

async function gridProjectLoadGrid(request: Request, gridDto: GridDto): Promise<GridDto> {
  if (gridDto.command?.commandEnum === GridCommandEnum.Save) {
    await projectsUpdate(request, await gridDataSaveUpdate<ProjectDto>(request, 'ProjectDto', gridDto, PROJECT_CONFIG.columns ?? [], false));
    await projectsInsert(request, gridDataSaveInsert<ProjectDto>(gridDto, PROJECT_CONFIG.columns ?? []));
  }

  if (gridDto.command?.commandEnum === GridCommandEnum.CustomButtonClick && gridDto.command.customName === 'Switch') {
    const rowIndex = gridDto.command.rowIndex;
    if (rowIndex !== undefined) {
      const rowKey = gridDto.state?.rowKeys?.[rowIndex];
      const projectName = rowKey !== undefined ? (await projectsLoadByIds(request, [rowKey]))[0]?.name : undefined;
      if (projectName !== undefined) {
        await userProject(request, projectName);
        alertAdd(request, AlertEnum.Success, `You switched to project ${projectName}!`);
      }
    }
  }

  // Delete confirmation (gridDataDeleteConfirm, opened by a row's Delete button or the toolbar's DeleteMulti button), like the Debug Data grid.
  await gridDataDelete(gridDto, async (ids) => {
    await projectsDelete(request, ids);
    // Selection is by rowIndex, which no longer matches the remaining rows.
    gridDto.state = { ...gridDto.state, isSelectedMulti: [] };
  });

  // Filter-Sort-Page: projects holds only the rows of the current page.
  const { rows: projects, state: fspState } = gridFsp(await projectsLoad(request), PROJECT_CONFIG.columns ?? [], gridDto.state);

  const headerRow: GridRowDto = {
    cells: [
      ...gridColumns(PROJECT_CONFIG.columns ?? []).map((column) => gridHeaderCell(column.columnName, gridDto.state?.sort)),
      { cellEnum: GridCellEnum.Header, text: 'Command' },
    ],
  };
  const rows: GridRowDto[] = projects.map((project, rowIndex) => ({
    cells: [
      ...gridColumns(PROJECT_CONFIG.columns ?? []).map(
        (column, columnIndex): GridCellDto => ({
          cellEnum: GridCellEnum.Edit,
          text: gridCellText(project[column.columnName as keyof ProjectDto], column),
          rowIndex,
          columnName: column.columnName,
          isSelectMulti: columnIndex === 0 ? true : undefined,
        }),
      ),
      {
        cellEnum: GridCellEnum.Custom,
        customs: [
          { text: 'Switch', name: 'Switch', customEnum: GridCustomEnum.Button, rowIndex } satisfies GridCustomDto,
          { text: 'Delete', name: 'Delete', customEnum: GridCustomEnum.Button, rowIndex } satisfies GridCustomDto,
        ],
        rowIndex,
      },
    ],
  }));

  // rowKey is the _id (ObjectId hex), since name is editable.
  const rowKeys: string[] = projects.map((project) => project._id?.toHexString() ?? '');
  const findRow = gridFindRow([...gridColumns(PROJECT_CONFIG.columns ?? []).map((column) => column.columnName), undefined]);

  const deleteMultiRow: GridRowDto = {
    cells: [
      {
        cellEnum: GridCellEnum.Custom,
        customs: [
          {
            text: 'Delete',
            name: 'DeleteMulti',
            customEnum: GridCustomEnum.Button,
            isDisabled: !gridIsAnySelectedMulti(gridDto),
          } satisfies GridCustomDto,
        ],
      },
    ],
  };

  const result: GridDto = {
    ...gridDto,
    title: PROJECT_CONFIG.title,
    setting: PROJECT_CONFIG.setting,
    tables: gridTables([deleteMultiRow], [headerRow, findRow, ...rows], [gridBarRow()]),
    state: { ...gridDto.state, ...fspState, rowKeys },
  };

  if (gridDto.command?.commandEnum === GridCommandEnum.New) {
    // Two new rows.
    gridDataNew(result, gridColumns(PROJECT_CONFIG.columns ?? []));
    gridDataNew(result, gridColumns(PROJECT_CONFIG.columns ?? []));
  }

  // Command is transient: clear it so it isn't re-processed on a later request.
  result.command = undefined;

  return result;
}
