import { DbDto } from './db-dto.js';

export interface UserDto extends DbDto {
  /** "Domain/<domainName>/Email/<email>/", set by the backend on sign-up (see userName in util-user.ts). */
  name?: string;
  email?: string;
  password?: string;
  /** ProjectDto.name of the project the user last switched to (set by userProject), copied into SessionDto.projectName on sign-in so it survives sign-out. Not cleared when that project is deleted. */
  projectName?: string;
}
