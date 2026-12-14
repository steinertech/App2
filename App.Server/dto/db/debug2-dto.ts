import { DbDto } from './db-dto.js';

export interface Debug2Dto extends DbDto {
  /** Entered by the user (a duplicate within the sectorKey is rejected by the database). */
  name?: string;
  text?: string;
}
