import { dbLoad, dbLoadByIds } from '../core/util-db.js';
import { DebugDto } from '../../dto/db/debug-dto.js';
import { DebugComponentDto } from '../../dto/db/debug-component-dto.js';

export async function debugLoad(request: Request): Promise<DebugDto[]> {
  return dbLoad<DebugDto>(request, 'DebugDto', false);
}

export async function debugComponentLoad(request: Request): Promise<DebugComponentDto[]> {
  return dbLoad<DebugComponentDto>(request, 'DebugComponentDto');
}

/** ids are ObjectId hex strings (the grid's rowKeys); invalid ones are ignored. */
export async function debugComponentLoadByIds(request: Request, ids: string[]): Promise<DebugComponentDto[]> {
  return dbLoadByIds<DebugComponentDto>(request, 'DebugComponentDto', ids);
}
