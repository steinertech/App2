import { dbLoad, dbLoadByIds } from '../core/util-db.js';
import { DebugDto } from '../../dto/db/debug-dto.js';
import { Debug2Dto } from '../../dto/db/debug2-dto.js';

export async function debugLoad(request: Request): Promise<DebugDto[]> {
  return dbLoad<DebugDto>(request, 'DebugDto', false);
}

export async function debug2Load(request: Request): Promise<Debug2Dto[]> {
  return dbLoad<Debug2Dto>(request, 'Debug2Dto');
}

/** ids are ObjectId hex strings (the grid's rowKeys); invalid ones are ignored. */
export async function debug2LoadByIds(request: Request, ids: string[]): Promise<Debug2Dto[]> {
  return dbLoadByIds<Debug2Dto>(request, 'Debug2Dto', ids);
}
