import { DbDto } from './db-dto.js';

export interface DebugComponentDto extends DbDto {
  /** Entered by the user (a duplicate within the sectorKey is rejected by the database). */
  name?: string;
  text?: string;
}
