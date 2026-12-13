import { DbDto } from './db-dto.js';

/** Membership of a user in a project. */
export interface ProjectUserDto extends DbDto {
  /** "ProjectName/<projectName>/Email/<email>/", set by the backend (see projectUserName in util-project-user.ts). */
  name?: string;
  /** ProjectDto.name of the project. */
  projectName?: string;
  /** UserDto.email of the user. */
  email?: string;
}
