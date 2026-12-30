import { DbDto } from './db-dto.js';

export enum Design2BandEnum {
  None = 0,
  Header = 1,
  Table = 2,
  Form = 3,
}

export interface Design2Dto extends DbDto {
  /** "BandName/<bandName>/", set by the backend on insert and update (see design2Name). Not shown in App.Web. */
  name?: `BandName/${string}/`;
  bandName?: string;
  bandEnum?: Design2BandEnum;
  sort?: number;
  headerTitle?: string;
  tableTitle?: string;
  tableName?: string;
  formTitle?: string;
  formTableName?: string;
  formRowCount?: number;
  formColumnCount?: number;
}
