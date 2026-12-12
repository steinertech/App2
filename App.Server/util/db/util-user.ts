import { randomUUID } from 'node:crypto';
import client, { DB_NAME } from '../core/util-db-client.js';
import { dbInsert, dbLoad, dbLoadByFilter, dbUpdate } from '../core/util-db.js';
import { UserDto } from '../../dto/db/user-dto.js';
import { SessionDto } from '../../dto/db/session-dto.js';
import { domainName, sessionChangedSet } from '../core/util-main.js';
import { sectorKeyDb, userSession } from '../core/util-sector-key.js';

/** Returns UserDto.name: "Domain/<domainName>/Email/<email>/". */
function userName(request: Request, email: string): string {
  return 'Domain/' + domainName(request) + '/Email/' + email + '/';
}

export async function signUp(request: Request, email: string, password: string) {
  await dbInsert<UserDto>(request, 'UserDto', [{ email, name: userName(request, email), password }], false);
}

export async function signIn(request: Request, email: string, password: string) {
  const user = (await dbLoadByFilter<UserDto>(request, 'UserDto', { email, password, name: userName(request, email) }, false))[0];
  if (!user) {
    return null;
  }

  const sessionId = randomUUID();

  await dbInsert<SessionDto>(
    request,
    'SessionDto',
    [{ email, isSignIn: true, sessionId, name: 'SessionId/' + sessionId + '/', projectName: user.projectName }],
    false,
  );
  sessionChangedSet(request);

  return sessionId;
}

export async function usersLoad(request: Request): Promise<UserDto[]> {
  return dbLoad<UserDto>(request, 'UserDto', false);
}

export async function signOut(request: Request) {
  const dto = await userSession(request);
  if (dto) {
    dto.isSignIn = false;
    await dbUpdate<SessionDto>(request, 'SessionDto', [{ _id: dto._id, isSignIn: false }], false);
    sessionChangedSet(request);
  }

  return dto;
}

export async function userProject(request: Request, projectName: string) {
  const dto = await userSession(request);
  if (dto) {
    dto.projectName = projectName;
    await dbUpdate<SessionDto>(request, 'SessionDto', [{ _id: dto._id, projectName }], false);

    const userCollection = client.db(DB_NAME).collection<UserDto>('myCollection');
    await userCollection.updateOne({ email: dto.email, sectorKey: await sectorKeyDb(request, 'UserDto'), type: 'UserDto' }, { $set: { projectName } });
    sessionChangedSet(request);
  }

  return dto;
}
