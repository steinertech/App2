import { DbDto } from './db-dto.js';

/**
 * One row of the Data grid on the Dynamic page. Its static fields are declared here; its dynamic column values (by SchemaDto.columnName of tableName, e.g. A, B) are further,
 * undeclared fields of the document: read them with gridRowValue, only write names allowed by dynamicIsColumnName (util-dynamic.ts).
 */
export interface DynamicDto extends DbDto {
  /** "Id/<random UUID>/", set by the backend on insert (randomUUID in util-dynamic.ts). */
  name?: string;
  tableName?: string;
}

/** One row of the Dynamic grid: a distinct SchemaDto.tableName (not persisted). */
export interface DynamicTableNameDto {
  tableName: string;
}
