import { randomUUID } from 'node:crypto';
import client, { DB_NAME } from '../core/util-db-client.js';
import { dbInsert, dbLoadByFilter, dbUpdate } from '../core/util-db.js';
import { UserDto } from '../../dto/db/user-dto.js';
import { SessionDto } from '../../dto/db/session-dto.js';
import { domainName, sessionChangedSet } from '../core/util-main.js';
import { sectorKeyDb, sessionName, userSession, userSessionCacheClear } from '../core/util-sector-key.js';
import { projectsLoadByEmail } from './util-project.js';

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

  // Membership check: keep the last selected project only if the user is still a project user of it (and it is not deleted); otherwise clear it on the user too.
  let projectName = user.projectName;
  if (projectName !== undefined && !(await projectsLoadByEmail(request, email)).some((dto) => dto.name === projectName)) {
    projectName = undefined;
    const userCollection = client.db(DB_NAME).collection<UserDto>('myCollection');
    await userCollection.updateOne({ _id: user._id, sectorKey: await sectorKeyDb(request, 'UserDto'), type: 'UserDto' }, { $unset: { projectName: '' } });
  }

  const sessionId = randomUUID();

  await dbInsert<SessionDto>(
    request,
    'SessionDto',
    [{ email, isSignIn: true, signInDate: new Date(), sessionId, name: sessionName(sessionId), projectName }],
    false,
  );
  userSessionCacheClear(request);
  sessionChangedSet(request);

  return sessionId;
}

export async function signOut(request: Request) {
  const dto = await userSession(request);
  if (dto) {
    dto.isSignIn = false;
    await dbUpdate<SessionDto>(request, 'SessionDto', [{ _id: dto._id, isSignIn: false }], false);
    userSessionCacheClear(request);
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
    userSessionCacheClear(request);
    sessionChangedSet(request);
  }

  return dto;
}
