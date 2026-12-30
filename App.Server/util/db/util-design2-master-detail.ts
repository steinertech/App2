import { dbDelete, dbInsert, dbLoad, dbUpdate } from '../core/util-db.js';
import { Design2MasterDetailDto, Design2MasterDetailName } from '../../dto/db/design2-master-detail-dto.js';

// Design2 master details are per project: sectorKeyProjectDb (the default of the db functions; like sectorKey(request, true)) also asserts the user is signed in (redirects to /sign-in otherwise).

export async function design2MasterDetailLoad(request: Request): Promise<Design2MasterDetailDto[]> {
  return dbLoad<Design2MasterDetailDto>(request, 'Design2MasterDetailDto');
}

/**
 * Derives a master detail's name:
 * "BandNameMaster/<bandNameMaster>/FieldNameMaster/<fieldNameMaster>/BandNameDetail/<bandNameDetail>/FieldNameDetail/<fieldNameDetail>/".
 */
function design2MasterDetailName(masterDetail: Design2MasterDetailDto): Design2MasterDetailName {
  return `BandNameMaster/${masterDetail.bandNameMaster ?? ''}/FieldNameMaster/${masterDetail.fieldNameMaster ?? ''}/BandNameDetail/${masterDetail.bandNameDetail ?? ''}/FieldNameDetail/${masterDetail.fieldNameDetail ?? ''}/`;
}

/** Whether masterDetail takes effect: isActive, and fieldNameMaster and fieldNameDetail set. */
export function design2MasterDetailIsEffective(masterDetail: Design2MasterDetailDto): boolean {
  return masterDetail.isActive === true && !!masterDetail.fieldNameMaster && !!masterDetail.fieldNameDetail;
}

/**
 * Returns a cycle of masterDetails as its bands (Design2Dto.bandName), each the master of the next, the first band repeated at the end
 * (e.g. [A, B, A]; [A, A] for a band that is its own master), or undefined if there is none.
 * Ones with no effect (design2MasterDetailIsEffective) are ignored.
 */
export function design2MasterDetailCycle(masterDetails: Design2MasterDetailDto[]): string[] | undefined {
  // master band → its detail bands.
  const detailBandNames = new Map<string, string[]>();
  for (const { bandNameMaster = '', bandNameDetail = '' } of masterDetails.filter(design2MasterDetailIsEffective)) {
    detailBandNames.set(bandNameMaster, [...(detailBandNames.get(bandNameMaster) ?? []), bandNameDetail]);
  }
  // Bands whose details (recursively) have no cycle.
  const doneBandNames = new Set<string>();
  const visit = (bandName: string, path: string[]): string[] | undefined => {
    const pathIndex = path.indexOf(bandName);
    if (pathIndex !== -1) {
      return [...path.slice(pathIndex), bandName];
    }
    if (doneBandNames.has(bandName)) {
      return undefined;
    }
    for (const detailBandName of detailBandNames.get(bandName) ?? []) {
      const cycle = visit(detailBandName, [...path, bandName]);
      if (cycle !== undefined) {
        return cycle;
      }
    }
    doneBandNames.add(bandName);
    return undefined;
  };
  for (const bandName of detailBandNames.keys()) {
    const cycle = visit(bandName, []);
    if (cycle !== undefined) {
      return cycle;
    }
  }
  return undefined;
}

/** Sets each master detail's name by design2MasterDetailName. */
export async function design2MasterDetailInsert(request: Request, masterDetails: Design2MasterDetailDto[]): Promise<Design2MasterDetailDto[]> {
  return dbInsert<Design2MasterDetailDto>(
    request,
    'Design2MasterDetailDto',
    masterDetails.map((masterDetail) => ({ ...masterDetail, name: design2MasterDetailName(masterDetail) })),
  );
}

/** Updates masterDetails by _id, setting each master detail's name by design2MasterDetailName. */
export async function design2MasterDetailUpdate(request: Request, masterDetails: Design2MasterDetailDto[]): Promise<Design2MasterDetailDto[]> {
  return dbUpdate<Design2MasterDetailDto>(
    request,
    'Design2MasterDetailDto',
    masterDetails.map((masterDetail) => ({ ...masterDetail, name: design2MasterDetailName(masterDetail) })),
  );
}

/** Deletes the master details by ids (ObjectId hex strings, the grid's rowKeys); invalid ids are ignored. Hard delete (like design2Delete), so the same master detail can be added again. */
export async function design2MasterDetailDelete(request: Request, ids: string[]): Promise<void> {
  return dbDelete(request, 'Design2MasterDetailDto', ids, true, false);
}
