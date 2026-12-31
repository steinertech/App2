import client, { DB_NAME } from './util-db-client.js';
import { domainName, redirectSet } from './util-main.js';
import { SessionDto } from '../../dto/db/session-dto.js';

// Sector keys and the session they require (userSession lives here, not in util-db.ts, so neither file imports the other in a cycle).

/** Lifetime of a session in seconds, counted from sign-in: the Max-Age of the sessionId cookie and the server-side expiry checked by userSession. */
export const SESSION_MAX_AGE_SECONDS = 3600;

/** userSession's result per request: every sectorKeyProjectDb/sectorKeyProjectStorage call needs the session, so it is queried once per request (the promise, so parallel callers share it). */
const userSessionByRequest = new WeakMap<Request, Promise<SessionDto | null>>();

/**
 * The signed in, not expired SessionDto of the request's sessionId cookie, or null. A session without signInDate (created before it existed) counts as expired.
 * Cached per request: whatever changes the session during the request (sign in, sign out, project switch) calls userSessionCacheClear.
 */
export function userSession(request: Request): Promise<SessionDto | null> {
  let result = userSessionByRequest.get(request);
  if (result === undefined) {
    result = userSessionLoad(request);
    userSessionByRequest.set(request, result);
  }
  return result;
}

/** Drops the request's cached userSession, so the next call reads the session from the database again. */
export function userSessionCacheClear(request: Request): void {
  userSessionByRequest.delete(request);
}

/** Returns SessionDto.name: "SessionId/<sessionId>/". */
export function sessionName(sessionId: string): string {
  return 'SessionId/' + sessionId + '/';
}

async function userSessionLoad(request: Request): Promise<SessionDto | null> {
  const cookieHeader = request.headers.get('cookie') ?? '';
  const sessionId = cookieHeader
    .split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith('sessionId='))
    ?.slice('sessionId='.length);

  if (!sessionId) {
    return null;
  }

  // Global sector (isProject false): the project sector key itself needs the session.
  const key = await sectorKeyDb(request, 'SessionDto');
  return client.db(DB_NAME).collection<SessionDto>('myCollection').findOne({
    sectorKey: key,
    type: 'SessionDto',
    // Uses the unique index { sectorKey: 1, name: 1 }; sessionId alone is not indexed and would scan every session of the domain.
    name: sessionName(sessionId),
    sessionId,
    isSignIn: true,
    signInDate: { $gt: new Date(Date.now() - SESSION_MAX_AGE_SECONDS * 1000) },
  });
}

/** The signed in SessionDto of the request; otherwise redirects to /sign-in and throws 'User not signed in!'. */
export async function userSessionAssert(request: Request): Promise<SessionDto> {
  const dto = await userSession(request);
  if (!dto) {
    redirectSet(request, '/sign-in');
    throw new Error('User not signed in!');
  }
  return dto;
}

async function sectorKey(request: Request, isProject: boolean = true): Promise<string> {
  if (isProject) {
    const dto = await userSessionAssert(request);
    // SessionDto.projectName mirrors UserDto.projectName (copied on sign-in, kept in sync by userProject).
    if (!dto.projectName) throw new Error('User has no project selected!');
    return 'Domain' + '/' + domainName(request) + '/' + 'Project' + '/' + dto.projectName + '/';
  }
  return 'Domain' + '/' + domainName(request) + '/' + 'Global' + '/';
}

/** sectorKey(request, false) plus "Type/<type>/", type being the name of a DbDto derived interface (e.g. 'UserDto'; interfaces don't exist at runtime, so it is passed by name). */
export async function sectorKeyDb(request: Request, type: string): Promise<string> {
  return (await sectorKey(request, false)) + 'Type' + '/' + type + '/';
}

/** sectorKey(request, true) plus "Type/<type>/", type being the name of a DbDto derived interface (e.g. 'Design2Dto'). Requires sign-in and a selected project like sectorKey. */
export async function sectorKeyProjectDb(request: Request, type: string): Promise<string> {
  return (await sectorKey(request, true)) + 'Type' + '/' + type + '/';
}

/** sectorKey(request, true) plus "Storage/", the path prefix of project blobs. Requires sign-in and a selected project like sectorKey. */
export async function sectorKeyProjectStorage(request: Request): Promise<string> {
  return (await sectorKey(request, true)) + 'Storage' + '/';
}
