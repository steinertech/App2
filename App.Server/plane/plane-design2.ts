import { GridCommandEnum, GridDto, GridPatchDto, GridPatchEnum, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { design2Delete, design2Insert, design2Load, design2Update } from '../util/db/util-design2.js';
import { Design2Dto } from '../dto/db/design2-dto.js';
import { GridConfigTypeEnum, GridConfigDto } from '../dto/grid-config-dto.js';
import { gridPatchDeleteMulti } from '../util/core/util-grid.js';
import { gridFilterMultiLoad } from '../util/core/util-grid-lookup.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';

/** Parses a whole number. Empty clears the value (null, since MongoDB's $set would skip or keep an undefined one). */
function design2SortFromText(text: string): number | null {
  const value = text.trim();
  if (value === '') {
    return null;
  }
  const result = Number(value);
  if (!Number.isInteger(result)) {
    throw new Error(`Sort "${text}" is not a whole number!`);
  }
  return result;
}

// name is not a column, so it's never sent to App.Web (design2Insert/design2Update set it: BandName/<bandName>/).
const DESIGN2_CONFIG: GridConfigDto = {
  title: 'Design2',
  columns: [
    { columnName: 'bandName' satisfies keyof Design2Dto, text: 'Band Name', typeEnum: GridConfigTypeEnum.Text },
    { columnName: 'sort' satisfies keyof Design2Dto, typeEnum: GridConfigTypeEnum.Number, valueFromText: design2SortFromText },
  ],
};

/** Loads the "design2" plane: the Design2 grid (GridPlaneDto.grids[0]). */
export async function planeDesign2Load(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = await gridDesign2Load(request, gridPlaneDto.grids?.[0] ?? {});
  return { ...gridPlaneDto, grids: [gridDto] };
}

/** Design2 grid: the Design2Dto rows of the project built by gridDataLoad, name set on Save by design2Update and design2Insert, (hard) deleted by design2Delete. */
async function gridDesign2Load(request: Request, gridDto: GridDto): Promise<GridDto> {
  return gridDataLoad<Design2Dto>(request, 'Design2Dto', gridDto, {
    ...DESIGN2_CONFIG,
    columns: DESIGN2_CONFIG.columns ?? [],
    save: async (updates, inserts) => {
      await design2Update(request, updates);
      await design2Insert(request, inserts);
    },
    delete: (ids) => design2Delete(request, ids),
  });
}

/**
 * Patches the "design2" plane's Design2 grid (GridPlaneDto.grids[0]): GridCommandEnum.FilterMulti opens the Filter Multi lookup (distinct texts of its column);
 * any other command (SelectMulti) enables/disables the DeleteMulti button.
 */
export async function planeDesign2Patch(request: Request, gridPlaneDto: GridPlaneDto): Promise<GridPlaneDto> {
  const gridDto = gridPlaneDto.grids?.[0] ?? {};
  if (gridDto.command?.commandEnum === GridCommandEnum.FilterMulti) {
    const lookupPlane = gridFilterMultiLoad(gridDto, DESIGN2_CONFIG.columns ?? [], await design2Load(request));
    return { ...gridPlaneDto, grids: [{ patches: [{ patchEnum: GridPatchEnum.Lookup, planeName: lookupPlane?.planeName, lookup: lookupPlane?.grids?.[0] } satisfies GridPatchDto] }] };
  }
  return { ...gridPlaneDto, grids: [await gridPatchDeleteMulti(request, gridDto)] };
}
