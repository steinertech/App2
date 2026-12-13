import { dbDelete, dbInsert, dbLoad, dbLoadByFilter, dbUpdate } from '../core/util-db.js';
import { ProjectUserDto } from '../../dto/db/project-user-dto.js';

// Project users are global (sectorKeyDb), like projects: they are looked up without a selected project.

/** Returns ProjectUserDto.name: "ProjectName/<projectName>/Email/<email>/". */
export function projectUserName(projectName: string, email: string): string {
  return 'ProjectName/' + projectName + '/Email/' + email + '/';
}

export async function projectUsersLoad(request: Request): Promise<ProjectUserDto[]> {
  return dbLoad<ProjectUserDto>(request, 'ProjectUserDto', false);
}

export async function projectUsersLoadByProjectName(request: Request, projectName: string): Promise<ProjectUserDto[]> {
  return dbLoadByFilter<ProjectUserDto>(request, 'ProjectUserDto', { projectName }, false);
}

export async function projectUsersLoadByEmail(request: Request, email: string): Promise<ProjectUserDto[]> {
  return dbLoadByFilter<ProjectUserDto>(request, 'ProjectUserDto', { email }, false);
}

/** Inserts a ProjectUserDto per item; name is built by projectUserName. */
export async function projectUsersInsert(request: Request, items: { projectName: string; email: string }[]): Promise<ProjectUserDto[]> {
  const dtos = items.map(({ projectName, email }) => ({ name: projectUserName(projectName, email), projectName, email }));
  return dbInsert<ProjectUserDto>(request, 'ProjectUserDto', dtos, false);
}

/** Deletes the project users by ids (ObjectId hex strings); invalid ones are ignored. Hard delete, so the same projectName/email can be added again. */
export async function projectUsersDelete(request: Request, ids: string[]): Promise<void> {
  return dbDelete(request, 'ProjectUserDto', ids, false, false);
}

/** Writes the Project User grid's modified (updates) and new (inserts) rows, (re)building each name by projectUserName. */
export async function projectUsersSave(request: Request, updates: ProjectUserDto[], inserts: ProjectUserDto[]): Promise<void> {
  for (const dto of [...updates, ...inserts]) {
    dto.name = projectUserName(dto.projectName ?? '', dto.email ?? '');
  }
  await dbUpdate<ProjectUserDto>(request, 'ProjectUserDto', updates, false);
  await dbInsert<ProjectUserDto>(request, 'ProjectUserDto', inserts, false);
}
