import { randomUUID } from 'node:crypto';
import client, { DB_NAME } from '../core/util-db-client.js';
import { dbInsert, dbLoadByFilter, dbLoadByIds, dbUpdate } from '../core/util-db.js';
import { DbDto } from '../../dto/db/db-dto.js';
import { DynamicDto, DynamicTableNameDto } from '../../dto/db/dynamic-dto.js';
import { SchemaDto } from '../../dto/db/schema-dto.js';
import { sectorKeyProjectDb } from '../core/util-sector-key.js';

// Like schemas, per project: sectorKeyProjectDb (the default of the db functions; like sectorKey(request, true)) also asserts the user is signed in (redirects to /sign-in otherwise).

/** Returns the distinct SchemaDto.tableName values of the project. */
export async function dynamicTableLoad(request: Request): Promise<DynamicTableNameDto[]> {
  const key = await sectorKeyProjectDb(request, 'SchemaDto');
  const collection = client.db(DB_NAME).collection<SchemaDto>('myCollection');
  const tableNames = await collection.distinct('tableName', { sectorKey: key, type: 'SchemaDto' });
  return tableNames.map((tableName): DynamicTableNameDto => ({ tableName }));
}

/** Returns the SchemaDto.columnName values of tableName, in creation order. */
export async function dynamicColumnNameLoad(request: Request, tableName: string): Promise<string[]> {
  const schemas = await dbLoadByFilter<SchemaDto>(request, 'SchemaDto', { tableName }, true, { _id: 1 });
  return schemas.map((schema) => schema.columnName);
}

/** DbDto fields, set by the backend: never a user-defined column, since column values are stored next to them in DynamicDto. */
const DYNAMIC_RESERVED_NAMES = Object.keys({ _id: true, sectorKey: true, type: true, name: true, isDeleted: true } satisfies Record<keyof DbDto, true>);

/** Whether columnName (user-defined, e.g. a SchemaDto.columnName or FieldName) can be written as a DynamicDto field: not a DbDto field and a plain MongoDB field name (not empty, no leading "$", no "."). */
export function dynamicIsColumnName(columnName: string): boolean {
  return columnName !== '' && !DYNAMIC_RESERVED_NAMES.includes(columnName) && !columnName.startsWith('$') && !columnName.includes('.');
}

/** Returns the rows with tableName, or all rows if tableName is undefined. */
export async function dynamicLoad(request: Request, tableName?: string): Promise<DynamicDto[]> {
  return dbLoadByFilter<DynamicDto>(request, 'DynamicDto', tableName === undefined ? {} : { tableName });
}

/** ids are ObjectId hex strings (the grid's rowKeys); invalid ones are ignored. */
export async function dynamicLoadByIds(request: Request, ids: string[]): Promise<DynamicDto[]> {
  return dbLoadByIds<DynamicDto>(request, 'DynamicDto', ids);
}

export async function dynamicInsert(request: Request, dynamicDtos: DynamicDto[]): Promise<DynamicDto[]> {
  return dbInsert<DynamicDto>(request, 'DynamicDto', dynamicDtos.map((dynamicDto) => ({ ...dynamicDto, name: 'Id/' + randomUUID() + '/' })));
}

/** Updates dynamicDtos by _id. */
export async function dynamicUpdate(request: Request, dynamicDtos: DynamicDto[]): Promise<DynamicDto[]> {
  return dbUpdate<DynamicDto>(request, 'DynamicDto', dynamicDtos);
}
