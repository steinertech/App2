import { dbDelete, dbInsert, dbLoadByFilter, dbLoadByIds, dbUpdate } from '../core/util-db.js';
import { userSessionAssert } from '../core/util-sector-key.js';
import { ProjectDto } from '../../dto/db/project-dto.js';
import { projectUsersInsert, projectUsersLoadByEmail } from './util-project-user.js';

// Projects are global (sectorKeyDb): they are looked up by domain, without a selected project.

/** The projects the signed-in user is a project user of (ProjectUserDto.email); requires sign-in. */
export async function projectsLoad(request: Request): Promise<ProjectDto[]> {
  const { email } = await userSessionAssert(request);
  return projectsLoadByEmail(request, email ?? '');
}

/** The (not deleted) projects email is a project user of (ProjectUserDto.email); no sign-in required (used by signIn before the session exists). */
export async function projectsLoadByEmail(request: Request, email: string): Promise<ProjectDto[]> {
  const projectNames = (await projectUsersLoadByEmail(request, email)).map((dto) => dto.projectName);
  return dbLoadByFilter<ProjectDto>(request, 'ProjectDto', { name: { $in: projectNames } }, false);
}

/** ids are ObjectId hex strings (the grid's rowKeys); invalid ones are ignored. */
export async function projectsLoadByIds(request: Request, ids: string[]): Promise<ProjectDto[]> {
  return dbLoadByIds<ProjectDto>(request, 'ProjectDto', ids, false);
}

/** Deletes the projects by ids (ObjectId hex strings, the grid's rowKeys); invalid ones are ignored. */
export async function projectsDelete(request: Request, ids: string[]): Promise<void> {
  return dbDelete(request, 'ProjectDto', ids, false);
}

/**
 * Throws if name is not a valid project name: empty, containing "/", or "." or ".." (also as %2e, like the storage path segments of util-storage.ts). The name is a segment of the project's sector key ("Domain/<domainName>/Project/<projectName>/"),
 * and blobs are scoped by key prefix, so a "/" would put a project's blobs below another project's (e.g. "A/Storage/x" inside the storage of "A"),
 * and a "." or ".." segment would resolve to another sector wherever the blob key is normalized as a URL path (".." to "Domain/<domainName>/Storage/").
 */
export function projectNameAssert(name: string | undefined): void {
  if (name === undefined || name.trim() === '') {
    throw new Error('Project name is empty!');
  }
  if (name.includes('/')) {
    throw new Error('Project name can not contain "/"!');
  }
  const nameDecoded = name.replace(/%2e/gi, '.');
  if (nameDecoded === '.' || nameDecoded === '..') {
    throw new Error('Project name can not be "." or ".."!');
  }
}

/** Inserts the projects (names checked by projectNameAssert) and adds the signed-in user as a project user of each (so projectsLoad returns them); requires sign-in. */
export async function projectsInsert(request: Request, projectDtos: ProjectDto[]): Promise<ProjectDto[]> {
  const { email } = await userSessionAssert(request);
  projectDtos.forEach((dto) => projectNameAssert(dto.name));
  const result = await dbInsert<ProjectDto>(request, 'ProjectDto', projectDtos, false);
  await projectUsersInsert(request, result.map((dto) => ({ projectName: dto.name ?? '', email: email ?? '' })));
  return result;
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
