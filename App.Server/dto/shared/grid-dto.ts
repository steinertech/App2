/** Data grid cell specific controls. One per GridCellDto (table cell), selected by GridCellDto.cellEnum. */
export enum GridCellEnum {
  None = 0,
  Edit = 1,
  Header = 2,
  /** Renders GridCellDto.controls; each GridControlDto.controlEnum (GridControlEnum) picks its widget. */
  Control = 3,
  Search = 4,
  Empty = 5,
  /** Renders GridCellDto.text as plain (read-only) text. */
  Label = 6,
  /** Search text box in the stackbar (top rows of the data table in the stack layout, see GRID_TABLE_INDEX_DATA). Rendered like Search, but its text is the GridStateDto.filterStacks entry of GridCellDto.columnName. */
  SearchStack = 7,
  /** Sort header in the stackbar (top rows of the data table in the stack layout, see GRID_TABLE_INDEX_DATA). Rendered like Header (arrow by GridCellDto.isSortAsc) but without the filter button; a click sends GridCommandEnum.SortStack. */
  HeaderStack = 8,
  /** Dropdown of GridCellDto.options with initial value GridCellDto.text; like Edit, a changed value has a GridDto.modifies entry. */
  Select = 9,
}

/**
 * Controls, rendered inside a GridCellEnum.Control cell. Multiple can be in one table cell (GridCellDto.controls).
 * Entries starting with Button render as a standard button: Button is generic (the backend handles the click by GridControlDto.name),
 * Button<Action> has its click behavior built into App.Web. All other entries render as their own widget.
 */
export enum GridControlEnum {
  None = 0,
  Label = 2,
  /** Text box with initial value GridControlDto.text; while its value differs from text, it has a GridDto.controlModifies entry. */
  Edit = 5,
  /** Breadcrumb of GridStateDto.pathSegments; clicking a segment sends GridCommandEnum.Control with pathIndex. */
  Path = 4,
  /** Image with url GridControlDto.imageUrl; GridControlDto.text is its alt text. */
  Image = 6,
  /** Data grid navigator: renders Reload, Save and New buttons (sending GridCommandEnum.Reload, Save and New), Previous row and Next row buttons (moving the selected row by one), plus Previous page and Next page buttons (decreasing/increasing GridStateDto.pageIndex by one, then sending GridCommandEnum.Reload), the text "Page GridStateDto.pageIndex + 1 of GridStateDto.pageCount" and a page size picker (GRID_PAGE_ROW_COUNTS; sets GridStateDto.pageRowCount and pageIndex 0, then sends GridCommandEnum.Reload). Without it, a grid has none of these buttons. */
  Navigator = 10,
  /** Generic button; clicking it sends GridCommandEnum.Control with controlName (GridControlDto.name). */
  Button = 1,
  /** Rendered like Button; clicking it opens the file picker, uploads the selected files to blob storage (presigned urls of /api/storage-upload), then sends GridCommandEnum.Reload. */
  ButtonUpload = 3,
  /** Rendered like Button; clicking it sends GridCommandEnum.ColumnChooser. */
  ButtonColumnChooser = 7,
  /** Rendered like Button with GridControlDto.text ("Layout Table", "Layout Stack" or "Layout Form", by GridStateDto.layoutEnum); clicking it sends GridCommandEnum.Layout. */
  ButtonLayout = 11,
  /** Rendered like Button; clicking it closes the plane containing this grid (sets it to null in the parent's GridDto.planes) without a server command call. */
  ButtonCancel = 8,
  /** Rendered like Button; clicking it calls the server with GridCommandEnum.Ok, then (on success) closes the plane containing this grid (sets it to null in the parent's GridDto.planes). */
  ButtonOk = 9,
}

export enum GridCommandEnum {
  None = 0,
  /** A control was clicked: a GridControlEnum.Button (controlName, rowIndex) or a segment of a Path (also pathIndex). */
  Control = 1,
  /** A GridCellEnum.Header was clicked (columnName); the backend sorts the grid by that column. */
  Sort = 2,
  Reload = 3,
  Save = 4,
  New = 5,
  /** A GridCellDto.isSelectMulti checkbox changed; rowIndex is the changed row, GridStateDto.selectedMultis the new selection. */
  SelectMulti = 6,
  /** Command to open the column chooser; sent to /api/grid-patch. */
  ColumnChooser = 7,
  /** A GridControlEnum.ButtonOk button was clicked; App.Web closes the plane containing the grid afterwards. */
  Ok = 8,
  /** The filter (triangle down) button of a GridCellEnum.Header was clicked (columnName); sent to /api/grid-patch. */
  FilterMulti = 9,
  /**
   * A cell was selected (rowIndex, GridStateDto.selectedRowIndex and selectedColumnName); sent to /api/grid-patch if its row changed and GridSettingDto.isSelectPatch
   * (e.g. to load a detail grid for the selected row) or its column changed and GridSettingDto.isSelectColumnPatch.
   */
  Select = 10,
  /** A GridControlEnum.ButtonLayout was clicked; the backend switches GridStateDto.layoutEnum to the next GridLayoutEnum (Table, Stack, Form, then Table again). */
  Layout = 11,
  /** A GridCellEnum.HeaderStack was clicked (columnName); the backend sorts the column/value rows within each document of the stack layout by it (GridStateDto.sortStack). */
  SortStack = 12,
}

/** Layout of a grid rendered by gridRender (GridStateDto.layoutEnum). None is rendered as Table. */
export enum GridLayoutEnum {
  None = 0,
  /** One row per document, one column per GridConfigColumnDto. */
  Table = 1,
  /** Per document one row per column (label and value). */
  Stack = 2,
  /** Per document two rows per column (label, then value below it). */
  Form = 3,
}

export interface GridControlDto {
  controlEnum?: GridControlEnum;
  text?: string;
  name?: string;
  rowIndex?: number;
  /** If true, render button as disabled */
  isDisabled?: boolean;
  /** Url of a GridControlEnum.Image */
  imageUrl?: string;
}

export interface GridCommandDto {
  commandEnum?: GridCommandEnum;
  columnName?: string;
  rowIndex?: number;
  controlName?: string;
  /** Index into GridStateDto.pathSegments of the clicked GridControlEnum.Path segment, or -1 for the Root item. */
  pathIndex?: number;
}

export interface GridCellDto {
  cellEnum?: GridCellEnum;
  controls?: GridControlDto[];
  text?: string;
  rowIndex?: number;
  columnName?: string;
  placeholder?: string;
  isSortAsc?: boolean;
  isNew?: boolean;
  /** If true, show checkbox */
  isSelectMulti?: boolean;
  /** Table columns and rows the cell covers (colSpan and rowSpan of its td; default 1); the cells it covers are not in GridRowDto.cells. */
  columnSpan?: number;
  rowSpan?: number;
  /** Texts to choose from in a GridCellEnum.Select cell (may differ per row). App.Web adds an empty entry, and text if it is not one of them. */
  options?: string[];
}

export interface GridRowDto {
  cells?: GridCellDto[];
}

/** One html table of a grid. See GridDto.tables. */
export interface GridTableDto {
  rows?: GridRowDto[];
}

export interface GridSortDto {
  isSortAsc?: boolean;
  columnName?: string;
}

export interface GridPathSegmentDto {
  name?: string;
  text?: string;
}

export interface GridModifyDto {
  cellEnum?: GridCellEnum;
  columnName?: string;
  /** Index into the GridStateDto.rowKeys sent with it (not for a new row, isNew, which has no rowKey). Only valid for the load it was modified in, so App.Web discards the modifies on every load. */
  rowIndex?: number;
  text?: string;
  textModified?: string;
  isNew?: boolean;
}

/** Text of a GridControlEnum.Edit changed by the user, identified by controlName (GridControlDto.name) and rowIndex. */
export interface GridControlModifyDto {
  controlName?: string;
  rowIndex?: number;
  /** Original GridControlDto.text */
  text?: string;
  textModified?: string;
}

/** What a GridPatchDto applies to. */
export enum GridPatchEnum {
  None = 0,
  /** Patches the GridControlDto with GridControlDto.name = GridPatchDto.name. */
  Control = 1,
  /** Opens GridPatchDto.lookup as lookup grid (the only grid of GridDto.planes[0]), e.g. for GridCommandEnum.ColumnChooser or FilterMulti. */
  Lookup = 2,
  /** Replaces the patched grid itself (the GridPlaneDto.grids entry it is returned for) with GridPatchDto.grid, or removes it if grid is undefined; e.g. a detail grid of the selected row of another grid. */
  Grid = 3,
}

export interface GridPatchDto {
  patchEnum?: GridPatchEnum;
  name?: string;
  rowIndex?: number;
  isDisabled?: boolean;
  /** Lookup grid of a GridPatchEnum.Lookup patch. */
  lookup?: GridDto;
  /** GridPlaneDto.planeName of the lookup's plane (GridDto.planes[0]) of a GridPatchEnum.Lookup patch, e.g. filterMulti, so the backend keeps it open on later commands. */
  planeName?: string;
  /** Replacement grid of a GridPatchEnum.Grid patch; undefined removes the grid. */
  grid?: GridDto;
}

export interface GridStateFilterMultiDto {
  /** Cell texts (GridConfigColumnDto.valueToText) selected in the Filter Multi lookup. */
  texts?: string[];
}

export interface GridStateDto {
  /** rowIndex of selected row. Explicitly undefined allowed, so App.Web can clear it (on filter, sort or paging). */
  selectedRowIndex?: number | undefined;
  /** columnName of selected column (the clicked data cell, together with selectedRowIndex). Explicitly undefined allowed, so App.Web can clear it (on filter, sort or paging). */
  selectedColumnName?: string | undefined;
  /** rowIndex of selected rows. Explicitly undefined allowed, so App.Web can clear it (on filter, sort or paging). */
  selectedMultis?: boolean[] | undefined;
  sort?: GridSortDto;
  /** Sort of the stackbar (GridCellEnum.HeaderStack), separate from sort: sorts the column/value rows within each document of the stack layout by displayed column name or value. */
  sortStack?: GridSortDto;
  pathSegments?: GridPathSegmentDto[];
  rowKeys?: string[];
  /** Names of the columns to display. */
  columnNames?: string[];
  /** Filter text per column (key: columnName, value: filter text). */
  filters?: Record<string, string>;
  /** Filter text per stackbar column (GridCellEnum.SearchStack; key: columnName, value: filter text), separate from filters: filters the column/value rows within each document of the stack layout by displayed column name or value. */
  filterStacks?: Record<string, string>;
  /** Multi filter per column (key: columnName), set by the Filter Multi lookup's Ok button; no entry if all texts are selected. */
  filterMultis?: Record<string, GridStateFilterMultiDto>;
  /** Index of the displayed page (0 = first); changed by the GridControlEnum.Navigator Previous/Next buttons. */
  pageIndex?: number;
  /** Number of pages; shown in the GridControlEnum.Navigator as "Page pageIndex + 1 of pageCount". */
  pageCount?: number;
  /** Number of rows per page; defaults to GRID_PAGE_ROW_COUNT_DEFAULT, max GRID_PAGE_ROW_COUNT_MAX (enforced by the backend). */
  pageRowCount?: number;
  /** What the grid or dialog refers to (e.g. the rowKeys of a pending delete), sent back to the server unchanged with every request. Can be changed in the browser, so the server must check it. Values must be JSON serializable. */
  context?: Record<string, unknown>;
  /** Layout of the grid; set by gridRender to GridConfigDto.layoutEnum (default Table) if not yet set, switched to the next layout by GridCommandEnum.Layout. */
  layoutEnum?: GridLayoutEnum;
}

/** Default and max GridStateDto.pageRowCount, and the page sizes offered by the GridControlEnum.Navigator page size picker. */
export const GRID_PAGE_ROW_COUNT_DEFAULT = 5;
export const GRID_PAGE_ROW_COUNT_MAX = 10;
export const GRID_PAGE_ROW_COUNTS = [5, 10];

/** Returns the GridStateDto.pathSegments names joined with "/" plus a trailing "/" (e.g. "a/b/"), or "" if there are no segments. */
export function gridStatePath(state: GridStateDto | undefined): string {
  return (state?.pathSegments ?? [])
    .map((pathSegment) => pathSegment.name)
    .filter((name): name is string => name !== undefined)
    .map((name) => `${name}/`)
    .join('');
}

export interface GridSettingDto {
  /** If true, selecting a row sends GridCommandEnum.Select (with GridStateDto.selectedRowIndex set) to /api/grid-patch, e.g. to load a detail grid for the selected row (GridPatchEnum.Grid) without reloading the grid's rows; otherwise selecting a row only highlights it on the client. */
  isSelectPatch?: boolean;
  /** If true, selecting a cell in another column sends GridCommandEnum.Select (with GridStateDto.selectedRowIndex and selectedColumnName set) to /api/grid-patch; otherwise a column change is only kept on the client and sent with the next command. */
  isSelectColumnPatch?: boolean;
  /** If true, changing a GridCellDto.isSelectMulti checkbox sends GridCommandEnum.SelectMulti to /api/grid-patch (e.g. to enable a DeleteMulti button); otherwise the new GridStateDto.selectedMultis is only kept on the client and sent with the next command. */
  isSelectMultiPatch?: boolean;
  /** If true, the GridControlEnum.Navigator has no New button (e.g. a grid whose rows are generated by the backend). */
  isNewHide?: boolean;
  /**
   * If true, GridCommandEnum.Reload (Reload button, paging, search), Sort and SortStack (gridCommandIsReload) are sent to /api/grid-patch, answered with a GridPatchEnum.Grid patch of this grid only;
   * otherwise they reload the whole plane via /api/grid-load. Only for a grid no other grid of the plane depends on (e.g. not a master grid).
   */
  isReloadPatch?: boolean;
}

export interface GridDto {
  /** Heading shown above the grid. Unlike setting, it is sent back to the server with every request. */
  title?: string;
  /** Debug text (e.g. the load or patch time) shown below title in small caps (nothing if undefined). Not sent back to the server (stripped by App.Web). */
  titleDebug?: string;
  /** Rendered as one html table each, in this order (see GRID_TABLE_INDEX_TOOLBAR, _DATA, _NAVIGATOR and _FOOTER): tables[0] toolbar rows, tables[1] data rows (header and find rows (in the stack layout instead the stackbar, GridCellEnum.HeaderStack and SearchStack) and data rows; or a dialog's content), tables[2] GridControlEnum.Navigator rows, optional tables[3] footer rows (e.g. a dialog's Ok and Cancel buttons). */
  tables?: GridTableDto[];
  state?: GridStateDto;
  /** Not sent back to the server (stripped by App.Web), so the backend must set it on every response. */
  setting?: GridSettingDto;
  command?: GridCommandDto;
  modifies?: GridModifyDto[];
  controlModifies?: GridControlModifyDto[];
  /** Nested grids (e.g. dialogs). planes[GRID_PLANE_INDEX_LOOKUP] is reserved for grid system lookups (e.g. Column Chooser, rendered by Grid.tsx as overlay); app dialogs start at planes[GRID_PLANE_INDEX_DIALOG]. A null entry is a plane closed by App.Web (GridControlEnum.ButtonCancel). */
  planes?: (GridPlaneDto | null)[];
  patches?: GridPatchDto[];
}

/** True for the commands which only reload the grid's own rows: with GridSettingDto.isReloadPatch they are sent to /api/grid-patch and answered with a GridPatchEnum.Grid patch of that grid. */
export function gridCommandIsReload(commandEnum: GridCommandEnum | undefined): boolean {
  return commandEnum === GridCommandEnum.Reload || commandEnum === GridCommandEnum.Sort || commandEnum === GridCommandEnum.SortStack;
}

/** Index into GridDto.tables of the toolbar rows. */
export const GRID_TABLE_INDEX_TOOLBAR = 0;
/** Index into GridDto.tables of the data rows (header and find rows (in the stack layout instead the stackbar, GridCellEnum.HeaderStack and SearchStack) and data rows; or a dialog's content). */
export const GRID_TABLE_INDEX_DATA = 1;
/** Index into GridDto.tables of the GridControlEnum.Navigator rows. */
export const GRID_TABLE_INDEX_NAVIGATOR = 2;
/** Index into GridDto.tables of the optional footer rows (e.g. a dialog's Ok and Cancel buttons). */
export const GRID_TABLE_INDEX_FOOTER = 3;

/** Index into GridDto.planes of the lookup plane (e.g. Column Chooser, Filter Multi). */
export const GRID_PLANE_INDEX_LOOKUP = 0;
/** Index into GridDto.planes of the first app dialog plane (e.g. Delete confirmation). */
export const GRID_PLANE_INDEX_DIALOG = 1;

/** A group of grids loaded and shown together: a top level plane (one loader in PLANE_LOADERS) or one nested over a grid (GridDto.planes), e.g. a lookup or dialog. */
export interface GridPlaneDto {
  /** Top level: key in PLANE_LOADERS (e.g. storage). Nested: identifies the open lookup (e.g. filterMulti); undefined for a dialog that needs no name. */
  planeName?: string;
  grids?: GridDto[];
}

/** Returns all GridDtos of the GridPlaneDto and, recursively, of every GridPlaneDto nested under GridDto.planes, as a flat list (depth-first, each grid before its nested grids). */
export function gridPlaneGrids(plane: GridPlaneDto | null | undefined): GridDto[] {
  return (plane?.grids ?? []).flatMap((grid) => [
    grid,
    ...(grid.planes ?? []).flatMap((nestedPlane) => gridPlaneGrids(nestedPlane)),
  ]);
}
