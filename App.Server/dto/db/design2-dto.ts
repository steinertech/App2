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
  /** Property of a Design2BandEnum.Header row (see DESIGN2_PROPERTY_COLUMNS, like the ones below). */
  headerTitle?: string;
  /** Properties of a Design2BandEnum.Table row. */
  tableTitle?: string;
  tableName?: string;
  /** Properties of a Design2BandEnum.Form row. */
  formTitle?: string;
  formTableName?: string;
  formRowCount?: number;
  formColumnCount?: number;
}
