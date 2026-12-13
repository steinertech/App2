import { dbDelete, dbInsert, dbLoad, dbLoadByIds, dbUpdate } from '../core/util-db.js';
import { ProjectDto } from '../../dto/db/project-dto.js';

// Projects are global (sectorKeyDb): they are looked up by domain, without a selected project.

export async function projectsLoad(request: Request): Promise<ProjectDto[]> {
  return dbLoad<ProjectDto>(request, 'ProjectDto', false);
}

/** ids are ObjectId hex strings (the grid's rowKeys); invalid ones are ignored. */
export async function projectsLoadByIds(request: Request, ids: string[]): Promise<ProjectDto[]> {
  return dbLoadByIds<ProjectDto>(request, 'ProjectDto', ids, false);
}

/** Deletes the projects by ids (ObjectId hex strings, the grid's rowKeys); invalid ones are ignored. */
export async function projectsDelete(request: Request, ids: string[]): Promise<void> {
  return dbDelete(request, 'ProjectDto', ids, false);
}

export async function projectsInsert(request: Request, projectDtos: ProjectDto[]): Promise<ProjectDto[]> {
  return dbInsert<ProjectDto>(request, 'ProjectDto', projectDtos, false);
}

/** Updates projectDtos by _id. Throws if a project's name is changed. */
export async function projectsUpdate(request: Request, projectDtos: ProjectDto[]): Promise<ProjectDto[]> {
  const ids = projectDtos.filter((dto) => dto._id !== undefined && dto.name !== undefined).map((dto) => dto._id!.toString());
  const nameById = new Map((await projectsLoadByIds(request, ids)).map((dto) => [dto._id!.toString(), dto.name]));
  for (const dto of projectDtos) {
    if (dto._id !== undefined && dto.name !== undefined && nameById.has(dto._id.toString()) && nameById.get(dto._id.toString()) !== dto.name) {
      throw new Error('Project name can not be changed!');
    }
  }
  return dbUpdate<ProjectDto>(request, 'ProjectDto', projectDtos, false);
}
