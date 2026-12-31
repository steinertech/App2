import { DbDto } from './db-dto.js';

export interface SessionDto extends DbDto {
  /** "SessionId/<sessionId>/" (sessionId being a random UUID), set by the backend on sign-in (see sessionName in util-sector-key.ts). */
  name?: string;
  email?: string;
  /** Selected project, copied from UserDto.projectName on sign-in and kept in sync by userProject. sectorKeyProjectDb/sectorKeyProjectStorage build "Domain/<domainName>/Project/<projectName>/" from it. */
  projectName?: string;
  isSignIn?: boolean;
  /** Time of sign-in, set by signIn. userSession treats the session as expired once it is older than SESSION_MAX_AGE_SECONDS. */
  signInDate?: Date;
  sessionId?: string;
}
