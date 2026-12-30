import { GridDto, GridPlaneDto } from '../dto/shared/grid-dto.js';
import { Design2MasterDetailDto } from '../dto/db/design2-master-detail-dto.js';
import { GridConfigColumnDto, GridConfigTypeEnum } from '../dto/grid-config-dto.js';
import { design2MasterDetailCycle, design2MasterDetailDelete, design2MasterDetailInsert, design2MasterDetailLoad, design2MasterDetailUpdate } from '../util/db/util-design2-master-detail.js';
import { gridFilterMultiLoad } from '../util/core/util-grid-lookup.js';
import { gridDataLoad } from '../util/core/util-grid-data.js';

// The Design2 Master Detail grid of the "design2" plane (GridPlaneDto.grids[2], see planeDesign2Load/planeDesign2Patch in plane-design2.ts).

/** Parses an "Is Active" cell text: true/yes/1 → true, false/no/0 or empty → false. */
function design2MasterDetailIsActiveFromText(text: string): boolean {
  const value = text.trim().toLowerCase();
  if (['true', 'yes', '1'].includes(value)) {
    return true;
  }
  if (['', 'false', 'no', '0'].includes(value)) {
    return false;
  }
  throw new Error(`Is Active "${text}" is not true or false!`);
}

// name is not a column, so it's never sent to App.Web (design2MasterDetailInsert/design2MasterDetailUpdate set it).
const DESIGN2_MASTER_DETAIL_COLUMNS: GridConfigColumnDto[] = [
  { columnName: 'bandNameMaster' satisfies keyof Design2MasterDetailDto, text: 'Master Band', typeEnum: GridConfigTypeEnum.Text },
  { columnName: 'fieldNameMaster' satisfies keyof Design2MasterDetailDto, text: 'Master Field', typeEnum: GridConfigTypeEnum.Text },
  { columnName: 'bandNameDetail' satisfies keyof Design2MasterDetailDto, text: 'Detail Band', typeEnum: GridConfigTypeEnum.Text },
  { columnName: 'fieldNameDetail' satisfies keyof Design2MasterDetailDto, text: 'Detail Field', typeEnum: GridConfigTypeEnum.Text },
  {
    columnName: 'isActive' satisfies keyof Design2MasterDetailDto,
    text: 'Is Active',
    typeEnum: GridConfigTypeEnum.Text,
    valueToText: (value) => (value === true ? 'true' : 'false'),
    valueFromText: design2MasterDetailIsActiveFromText,
  },
];

/** Builds the Design2 Master Detail grid: the Design2MasterDetailDto rows of the project. No other grid depends on it. */
export async function gridDesign2MasterDetailLoad(request: Request, gridDto: GridDto): Promise<GridDto> {
  return gridDataLoad<Design2MasterDetailDto>(request, 'Design2MasterDetailDto', gridDto, {
    title: 'Design2 Master Detail',
    columns: DESIGN2_MASTER_DETAIL_COLUMNS,
    save: async (updates, inserts) => {
      // Nothing is written if the saved master details would be circular. The error keeps App.Web's unsaved input, so the user can correct it.
      const cycle = design2MasterDetailCycle([
        ...(await design2MasterDetailLoad(request)).map((masterDetail) =>
          updates.find((update) => update._id?.toHexString() === masterDetail._id?.toHexString()) ?? masterDetail),
        ...inserts,
      ]);
      if (cycle !== undefined) {
        throw new Error(`Design2 Master Detail is circular: ${cycle.join(' → ')}`);
      }
      await design2MasterDetailUpdate(request, updates);
      await design2MasterDetailInsert(request, inserts);
    },
    delete: (ids) => design2MasterDetailDelete(request, ids),
  });
}

/** Returns the Filter Multi lookup plane (distinct texts of its column) of the Design2 Master Detail grid gridDto, for planeDesign2Patch. */
export async function gridDesign2MasterDetailFilterMultiLoad(request: Request, gridDto: GridDto): Promise<GridPlaneDto | undefined> {
  return gridFilterMultiLoad(gridDto, DESIGN2_MASTER_DETAIL_COLUMNS, await design2MasterDetailLoad(request));
}
