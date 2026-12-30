import { DbDto } from './db-dto.js';

export type Design2MasterDetailName =
  `BandNameMaster/${string}/FieldNameMaster/${string}/BandNameDetail/${string}/FieldNameDetail/${string}/`;

export interface Design2MasterDetailDto extends DbDto {
  /** "BandNameMaster/<bandNameMaster>/FieldNameMaster/<fieldNameMaster>/BandNameDetail/<bandNameDetail>/FieldNameDetail/<fieldNameDetail>/". */
  name?: Design2MasterDetailName;
  /** References Design2Dto.bandName of the master band. */
  bandNameMaster?: string;
  fieldNameMaster?: string;
  /** References Design2Dto.bandName of the detail band. */
  bandNameDetail?: string;
  fieldNameDetail?: string;
  /** Only if true does the master detail take effect; undefined counts as false. */
  isActive?: boolean;
}
