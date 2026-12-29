import { GRID_PLANE_INDEX_DIALOG, GRID_TABLE_INDEX_DATA, GridCellDto, GridCellEnum, GridCommandEnum, GridControlEnum, GridDto, GridRowDto } from '../../dto/shared/grid-dto.js';
import { GridConfigColumnDto, GridConfigDto } from '../../dto/grid-config-dto.js';
import { DbDto } from '../../dto/db/db-dto.js';
import { dbDelete, dbInsert, dbLoad, dbLoadByIds, dbUpdate } from './util-db.js';
import { gridCellEditable, gridCellText, gridRowValue, gridCellValue, gridColumns, gridFsp, gridIsCommand, gridModifyRowKey, gridRowValueSet, gridSelectedMultiRowKeys, gridTables } from './util-grid.js';
import { gridColumnChooserLoad, gridColumnChooserOk, gridFilterMultiLoad, gridFilterMultiOk, gridLookupSet } from './util-grid-lookup.js';
import { gridRender, gridRenderFormRows } from './util-grid-render.js';
import { titleCase } from './util-main.js';

// Generic data grid of the DbDto documents of one type (like the db functions of util-db.ts: sector by sectorKeyProjectDb, or sectorKeyDb if not isProject).
// Every rowKey is the document's _id (ObjectId hex), since name is editable or not sent to App.Web.

/** Options of gridDataLoad. */
export interface GridDataConfig<T extends DbDto> extends GridConfigDto {
  /** All columns (GridConfigDto.columns); the rendered ones are those of gridColumns. */
  columns: GridConfigColumnDto[];
  /** Writes Save's modified rows (gridDataSaveUpdate) and new rows (gridDataSaveInsert); default dbUpdate and dbInsert. */
  save?: (updates: T[], inserts: T[]) => Promise<void>;
  /** Loads all documents of the grid (before filter, sort and page); default dbLoad. Delete and Save update only documents it returns (rowKeys come from App.Web). */
  load?: () => Promise<T[]>;
  /** Deletes the confirmed rows by ids (ObjectId hex); default dbDelete. */
  delete?: (ids: string[]) => Promise<void>;
}

/**
 * Builds a data grid of all documents of type, rendered by gridRender (toolbar, header, find row, one row per document of the page, navigator). Handles Delete and
 * DeleteMulti (gridDataDelete, not if config.isDeleteHide), Save (gridDataSaveUpdate, gridDataSaveInsert, written by config.save), New (gridDataNew), Column Chooser Ok and Filter Multi
 * Ok; the lookup (planes[0]) is the Column Chooser or Filter Multi kept open.
 */
export async function gridDataLoad<T extends DbDto>(request: Request, type: string, gridDto: GridDto, config: GridDataConfig<T>, isProject = true): Promise<GridDto> {
  const { columns: allColumns, isColumnChooser } = config;

  // Column Chooser Ok: apply the chosen columns (GridStateDto.columnNames) before the rows are built.
  if (isColumnChooser) {
    gridColumnChooserOk(gridDto, allColumns);
  }

  // Selection is by rowIndex: remember it by rowKey so it can be mapped onto the reloaded rows (deleted rows drop out).
  const selectedMultiRowKeys = new Set(gridSelectedMultiRowKeys(gridDto));

  // rowKeys come from App.Web and the db functions only check the sector: if config.load narrows the rows within it (e.g. to the user's projects),
  // delete and update only its documents (loaded once, before any write, and only if one happens), so a forged rowKey can't reach others.
  let loadIdsPromise: Promise<Set<string>> | undefined;
  const idsAllowed = async (ids: string[]): Promise<string[]> => {
    if (config.load === undefined || ids.length === 0) {
      return ids;
    }
    loadIdsPromise ??= config.load().then((dtos) => new Set(dtos.map((dto) => dto._id?.toHexString()).filter((id): id is string => id !== undefined)));
    const loadIds = await loadIdsPromise;
    return ids.filter((id) => loadIds.has(id));
  };

  const deleteIds = config.delete ?? ((ids: string[]) => dbDelete(request, type, ids, isProject));
  // Commands come from App.Web: hiding the buttons alone would not prevent a delete.
  if (!config.isDeleteHide) {
    await gridDataDelete(gridDto, async (ids) => deleteIds(await idsAllowed(ids)));
  }

  if (gridDto.command?.commandEnum === GridCommandEnum.Save) {
    const updatesAll = await gridDataSaveUpdate<T>(request, type, gridDto, allColumns, isProject);
    const updateIds = new Set(await idsAllowed(updatesAll.map((dto) => dto._id?.toHexString() ?? '')));
    const updates = updatesAll.filter((dto) => updateIds.has(dto._id?.toHexString() ?? ''));
    const inserts = gridDataSaveInsert<T>(gridDto, allColumns);
    if (config.save !== undefined) {
      await config.save(updates, inserts);
    } else {
      await dbUpdate<T>(request, type, updates, isProject);
      await dbInsert<T>(request, type, inserts, isProject);
    }
  }

  const allDtos = config.load !== undefined ? await config.load() : await dbLoad<T>(request, type, isProject);

  // Filter Multi Ok: apply the chosen texts (GridStateDto.filterMultis) before the rows are built.
  gridFilterMultiOk(gridDto, allColumns, allDtos);

  // Filter-Sort-Page: dtos holds only the rows of the current page.
  const { rows: dtos, state: fspState } = gridFsp(allDtos, allColumns, gridDto.state);
  const columns = gridColumns(allColumns, isColumnChooser ? gridDto.state : undefined);

  const result = gridRender(gridDto, dtos, columns, fspState, selectedMultiRowKeys, config);

  if (gridDto.command?.commandEnum === GridCommandEnum.New) {
    gridDataNew(result, columns);
  }

  // Lookup (planes[0]): Column Chooser (opened by the plane's patcher, kept open while planes[0].planeName is columnChooser)
  // or Filter Multi (opened by the plane's patcher, kept open while planes[0].planeName is filterMulti).
  gridLookupSet(result, (isColumnChooser ? gridColumnChooserLoad(gridDto, allColumns) : undefined) ?? gridFilterMultiLoad(gridDto, allColumns, allDtos));

  // Command is transient: clear it so it isn't re-processed on a later request.
  result.command = undefined;

  return result;
}

/**
 * Handles the delete commands of a data grid: the confirmation's Yes deletes its rowKeys (deleteIds) and closes it, a row's Delete or the toolbar's DeleteMulti
 * (with selected rows) opens it (gridDataDeleteConfirm). The confirmation lives at gridDto.planes[1].grids[0] (planes[0] is the lookup), carrying GridStateDto.context.rowKeys.
 */
export async function gridDataDelete(gridDto: GridDto, deleteIds: (ids: string[]) => Promise<void>): Promise<void> {
  const selectedMultiRowKeys = gridSelectedMultiRowKeys(gridDto);

  const confirmGridDto = gridDto.planes?.[GRID_PLANE_INDEX_DIALOG]?.grids?.[0];
  if (confirmGridDto !== undefined) {
    // Its Cancel button (GridControlEnum.ButtonCancel) closes the dialog in App.Web without a server call.
    if (gridIsCommand(confirmGridDto, 'Yes')) {
      const rowKeys = confirmGridDto.state?.context?.rowKeys;
      if (Array.isArray(rowKeys)) {
        await deleteIds(rowKeys.filter((rowKey): rowKey is string => typeof rowKey === 'string'));
      }
      gridDto.planes = undefined;
    } else {
      // Rows aren't sent back by the client: rebuild them so the dialog stays visible across other commands.
      gridDto.planes = [null, { grids: [{ ...gridDataDeleteConfirm(confirmGridDto.state?.context?.rowKeys), command: undefined }] }];
    }
  }

  if (gridIsCommand(gridDto, 'Delete')) {
    const rowIndex = gridDto.command?.rowIndex;
    const rowKey = rowIndex !== undefined ? gridDto.state?.rowKeys?.[rowIndex] : undefined;
    if (rowKey !== undefined) {
      gridDto.planes = [null, { grids: [gridDataDeleteConfirm([rowKey])] }];
    }
  }

  if (gridIsCommand(gridDto, 'DeleteMulti') && selectedMultiRowKeys.length > 0) {
    gridDto.planes = [null, { grids: [gridDataDeleteConfirm(selectedMultiRowKeys)] }];
  }
}

/** Whether a modify of a cellEnum cell is saved: the editable cells of gridCellEditable. cellEnum comes from App.Web, so GridConfigColumnDto.isReadOnly is checked too. */
function gridDataIsEditable(cellEnum: GridCellEnum | undefined): boolean {
  return cellEnum === GridCellEnum.Edit || cellEnum === GridCellEnum.Select;
}

/** A modified text set on dto by gridDataSaveUpdate or gridDataSaveInsert. */
interface GridDataSaved {
  dto: DbDto;
  column: GridConfigColumnDto;
  text: string | undefined;
}

/**
 * Throws if a saved text is not one of its column's options (GridConfigColumnDto.rowToOptions); empty clears the value. Called once all modifies are set, so
 * options depending on another column of the row use its new value. Checked for Edit cells too, since cellEnum comes from App.Web.
 */
function gridDataOptionsCheck(saved: GridDataSaved[]): void {
  for (const { dto, column, text } of saved) {
    const options = column.rowToOptions?.(dto);
    if (options !== undefined && text !== undefined && text !== '' && !options.includes(text)) {
      throw new Error(`Value "${text}" is not an option of ${column.text ?? titleCase(column.columnName) ?? ''}!`);
    }
  }
}

/**
 * Returns the documents of type modified by gridDto's modifies (not isNew; loaded by their gridModifyRowKey with dbLoadByIds) with the modified Edit and
 * Select cells of the rendered columns (gridColumns(columns)) set by gridCellValue and gridRowValueSet. Throws if a text is not one of its options (gridDataOptionsCheck). Not written.
 */
export async function gridDataSaveUpdate<T extends DbDto>(request: Request, type: string, gridDto: GridDto, columns: GridConfigColumnDto[], isProject = true): Promise<T[]> {
  const modifies = (gridDto.modifies ?? []).filter((modify) => !modify.isNew);
  const ids = [...new Set(modifies.map((modify) => gridModifyRowKey(gridDto, modify)))];

  const dtos = ids.length > 0 ? await dbLoadByIds<T>(request, type, ids, isProject) : [];

  const renderedColumns = gridColumns(columns);
  const saved: GridDataSaved[] = [];

  for (const modify of modifies) {
    const column = renderedColumns.find((column) => column.columnName === modify.columnName);
    if (modify.columnName === undefined || !gridDataIsEditable(modify.cellEnum) || column === undefined || column.isReadOnly) {
      continue;
    }

    const rowKey = gridModifyRowKey(gridDto, modify);
    const dto = dtos.find((dto) => dto._id?.toHexString() === rowKey);
    if (dto) {
      gridRowValueSet(dto, column, gridCellValue(modify.textModified, column));
      saved.push({ dto, column, text: modify.textModified });
    }
  }
  gridDataOptionsCheck(saved);

  return dtos;
}

/** Returns one new document per new row (isNew modifies, by rowIndex; dtoNew its initial value) with its Edit and Select cells of the rendered columns set by gridCellValue and gridRowValueSet. Throws if a text is not one of its options (gridDataOptionsCheck). Not written. */
export function gridDataSaveInsert<T extends DbDto>(gridDto: GridDto, columns: GridConfigColumnDto[], dtoNew: () => T = () => ({}) as T): T[] {
  const modifies = (gridDto.modifies ?? []).filter((modify) => modify.isNew);

  const renderedColumns = gridColumns(columns);

  const dtosByRowIndex = new Map<number, T>();
  const saved: GridDataSaved[] = [];

  for (const modify of modifies) {
    const column = renderedColumns.find((column) => column.columnName === modify.columnName);
    if (modify.rowIndex === undefined || modify.columnName === undefined || !gridDataIsEditable(modify.cellEnum) || column === undefined || column.isReadOnly) {
      continue;
    }

    const dto = dtosByRowIndex.get(modify.rowIndex) ?? dtoNew();
    gridRowValueSet(dto, column, gridCellValue(modify.textModified, column));
    dtosByRowIndex.set(modify.rowIndex, dto);
    saved.push({ dto, column, text: modify.textModified });
  }
  gridDataOptionsCheck(saved);

  return [...dtosByRowIndex.values()];
}

/** Returns the "Delete item?" confirmation GridDto (Yes button and client-side GridControlEnum.ButtonCancel button) carrying rowKeys (ObjectId hex) in GridStateDto.context. */
export function gridDataDeleteConfirm(rowKeys: unknown): GridDto {
  const count = Array.isArray(rowKeys) ? rowKeys.length : 0;
  const text = count === 1 ? 'Delete item?' : `Delete ${count} items?`;
  const textRow: GridRowDto = {
    cells: [{ cellEnum: GridCellEnum.Control, controls: [{ controlEnum: GridControlEnum.Label, text }] }],
  };
  const buttonRow: GridRowDto = {
    cells: [
      {
        cellEnum: GridCellEnum.Control,
        controls: [
          { controlEnum: GridControlEnum.Button, text: 'Yes', name: 'Yes' },
          { controlEnum: GridControlEnum.ButtonCancel, text: 'Cancel' },
        ],
      },
    ],
  };
  return { title: 'Confirmation', tables: gridTables([], [textRow, buttonRow]), state: { context: { rowKeys } } };
}

/**
 * Appends one empty, editable new row (one cell per rendered column) to the data table (GridDto.tables[1]). A column of newValues (e.g. the master values of a
 * content view detail grid, set by its Save insert) is a label with its value instead. With formRows (GridConfigDto.formRows of a grid in the form layout) the new
 * row is an empty form (gridRenderFormRows) instead, its rowIndex after the documents of the page.
 */
export function gridDataNew(gridDto: GridDto, columns: GridConfigColumnDto[], newValues?: Record<string, string>, formRows?: GridConfigColumnDto[][]): void {
  const dataTable = gridDto.tables?.[GRID_TABLE_INDEX_DATA];
  if (dataTable === undefined) {
    return;
  }
  const rows = dataTable.rows ?? [];

  const newCell = (column: GridConfigColumnDto): GridCellDto => {
    const newValue = column.columnName !== undefined ? newValues?.[column.columnName] : undefined;
    return newValue !== undefined ? { cellEnum: GridCellEnum.Label, text: newValue } : { ...gridCellEditable({}, column), placeholder: 'New' };
  };

  if (formRows !== undefined) {
    // A read-only column shows its value of an empty row (e.g. a constant text).
    const formCell = (column: GridConfigColumnDto): GridCellDto =>
      column.isReadOnly ? { cellEnum: GridCellEnum.Label, text: gridCellText(gridRowValue({}, column), column) } : newCell(column);
    dataTable.rows = [...rows, ...gridRenderFormRows(formRows, formCell, { rowIndex: gridDto.state?.rowKeys?.length ?? 0, isNew: true })];
    return;
  }

  const rowIndex = rows.length;
  const newRow: GridRowDto = {
    cells: columns.map((column) => ({ ...newCell(column), columnName: column.columnName, rowIndex, isNew: true })),
  };

  dataTable.rows = [...rows, newRow];
}
