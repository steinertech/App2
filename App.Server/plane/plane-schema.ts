import { GridCommandEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { schemaDelete, schemaLoad, schemaUpdate, schemaInsert } from '../util/db/util-schema.js';
import { SchemaDto } from '../dto/db/schema-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridPatchDeleteMulti } from '../util/core/util-grid.js';
import { gridFilterMultiLoad } from '../util/core/util-grid-lookup.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';

const SCHEMA_CONFIG: GridConfigDto = {
  title: 'Schema',
  columns: (['tableName', 'columnName'] as const satisfies readonly (keyof SchemaDto)[]).map(
    (columnName): GridConfigColumnDto => ({ columnName, typeEnum: GridConfigTypeEnum.Text }),
  ),
};

/** Loads the "schema" plane: the schema grid (GridPlaneDto.grids[0]). */
export async function planeSchemaLoad(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = await gridSchemaLoad(request, gridPlaneDto.grids?.[0] ?? {});
  return { ...gridPlaneDto, grids: [gridDto] };
}

/** Schema grid: the SchemaDto rows of the project built by gridDataLoad, name built on Save by schemaUpdate and schemaInsert, (hard) deleted by schemaDelete. */
async function gridSchemaLoad(request: Request, gridDto: GridDto): Promise<GridDto> {
  return gridDataLoad<SchemaDto>(request, 'SchemaDto', gridDto, {
    ...SCHEMA_CONFIG,
    columns: SCHEMA_CONFIG.columns ?? [],
    save: async (updates, inserts) => {
      await schemaUpdate(request, updates);
      await schemaInsert(request, inserts.map((dto) => ({ ...dto, tableName: dto.tableName ?? '', columnName: dto.columnName ?? '' })));
    },
    delete: (ids) => schemaDelete(request, ids),
  });
}

/**
 * Patches the "schema" plane's schema grid (GridPlaneDto.grids[0]): GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column);
 * any other command (SelectMulti) enables/disables the DeleteMulti button.
 */
export async function planeSchemaPatch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(gridDto, SCHEMA_CONFIG.columns ?? [], await schemaLoad(request));
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }] };
  }
  return { ...gridPlaneDto, grids: [await gridPatchDeleteMulti(request, gridDto)] };
}
