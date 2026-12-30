import { dbDelete, dbInsert, dbLoad, dbLoadByIds, dbUpdate } from '../core/util-db.js';
import { Design2Dto } from '../../dto/db/design2-dto.js';

// Design2 rows are per project: sectorKeyProjectDb (the default of the db functions; like sectorKey(request, true)) also asserts the user is signed in (redirects to /sign-in otherwise).

export async function design2Load(request: Request): Promise<Design2Dto[]> {
  return dbLoad<Design2Dto>(request, 'Design2Dto');
}

/** ids are ObjectId hex strings (the grid's rowKeys); invalid ones are ignored. */
export async function design2LoadByIds(request: Request, ids: string[]): Promise<Design2Dto[]> {
  return dbLoadByIds<Design2Dto>(request, 'Design2Dto', ids);
}

/** Derives a row's name from its band name: "BandName/<bandName>/". */
function design2Name(design2Dto: Design2Dto): `BandName/${string}/` {
  return `BandName/${design2Dto.bandName ?? ''}/`;
}

/** Sets each row's name by design2Name. */
export async function design2Insert(request: Request, design2Dtos: Design2Dto[]): Promise<Design2Dto[]> {
  return dbInsert<Design2Dto>(request, 'Design2Dto', design2Dtos.map((design2Dto) => ({ ...design2Dto, name: design2Name(design2Dto) })));
}

/** Updates design2Dtos by _id, setting each row's name by design2Name. */
export async function design2Update(request: Request, design2Dtos: Design2Dto[]): Promise<Design2Dto[]> {
  return dbUpdate<Design2Dto>(request, 'Design2Dto', design2Dtos.map((design2Dto) => ({ ...design2Dto, name: design2Name(design2Dto) })));
}

/** Deletes the rows by ids (ObjectId hex strings); invalid ones are ignored. Hard delete, so the same bandName can be added again. */
export async function design2Delete(request: Request, ids: string[]): Promise<void> {
  return dbDelete(request, 'Design2Dto', ids, true, false);
}
