import { GridControlDto, GridLayoutEnum, GridSettingDto } from './shared/grid-dto.js';

export enum GridConfigTypeEnum {
  None = 0,
  Text = 1,
  Number = 2,
  Boolean = 3,
  /** Any value, by the default functions valueToTextDefault, valueFromTextDefault, valueCompareDefault and valueFilterDefault. */
  Default = 4,
}

export interface GridConfigColumnDto {
  columnName?: string;
  /** Header text. Defaults to titleCase(columnName). */
  text?: string;
  /**
   * Type of the values entered: a text that isn't a number (Number) or Yes or No (Boolean) throws an Error (see gridCellValue); empty clears the value.
   * None (if not set) and Text are not checked. Default isn't checked either, but uses the value default functions (util-grid.ts) for each of valueToText,
   * valueFromText, valueCompare and valueFilter not set, so an entered "Yes" is saved as true and "10" as a number.
   */
  typeEnum?: GridConfigTypeEnum;
  /** If true, the column is not sent to App.Web (see gridColumns). */
  isHide?: boolean;
  /** If true, the column's cells are read-only text (GridCellEnum.Label, see gridCellEditable), and gridDataLoad's Save ignores changes to them. */
  isReadOnly?: boolean;
  /** If set, sorting by this column sorts by columnNameSort instead of columnName. */
  columnNameSort?: string;
  /**
   * Converts the column's raw value to the cell text, e.g. 5600 → "5.6kg" (see gridCellText). Not called for a missing (undefined or null) value,
   * whose text is always "". Defaults to String(value). Also used by the filter's partial text match.
   */
  valueToText?: (value: unknown) => string;
  /**
   * Parses a cell text back to the column's raw value, e.g. "5.6kg" → 5600 (see gridCellValue). Defaults to valueFromTextDefault for a Number, Boolean or Default
   * column, otherwise to the text itself. Returns undefined
   * if text can't be parsed; may also throw an Error, whose message reaches the user as an alert (see apiHandler).
   * Also used by the filter to parse the operands of a compare ("> 5.6kg") or range ("1kg..2kg").
   */
  valueFromText?: (text: string) => unknown;
  /** Returns the column's raw value of a row, e.g. a constant text (see gridRowValue). Defaults to row[columnName]. */
  rowToValue?: (row: object) => unknown;
  /**
   * Returns the texts to choose from in the column's cell of a row (GridCellDto.options of a GridCellEnum.Select cell); may differ per row. Undefined (or not set)
   * is a text box (GridCellEnum.Edit). A new row has no document yet: row is then an empty object.
   */
  rowToOptions?: (row: object) => string[] | undefined;
  /** Only in GridConfigDto.formRows: form columns and form rows the cell covers (default 1); the covered cells must be left out of formRows. */
  columnSpan?: number;
  rowSpan?: number;
  /**
   * Compares two raw values of the column for sorting, ascending like Array.sort (negative: a before b); the descending direction is applied by gridFspCompare.
   * Not called for a missing (undefined or null) value, which always comes last. Defaults to valueCompareDefault. Also used to order the Filter Multi lookup.
   * With columnNameSort, the one of the columnNameSort column is used if set.
   */
  valueCompare?: (a: unknown, b: unknown) => number;
  /**
   * Returns true if a raw value of the column matches the filter text of the find row (trimmed, not empty; see gridFspFilterMatch). Not called for a missing
   * (undefined or null) value, which never matches. Defaults to valueFilterDefault for a Default column, otherwise to a partial match on the
   * cell text, plus compare and range for a number value.
   */
  valueFilter?: (value: unknown, filter: string) => boolean;
}

export interface GridConfigDto {
  /** Grid title (GridDto.title). */
  title: string;
  columns?: GridConfigColumnDto[];
  /**
   * Returns the key of a row (its GridStateDto.rowKeys entry), unique within the grid; for rows of gridRender that are not a DbDto. Defaults to the row's _id
   * (ObjectId hex). Not for gridDataLoad, which saves and deletes by _id.
   */
  rowToKey?: (row: object) => string;
  /** Toolbar Column Chooser button (its lookup opened by the plane's patcher with gridColumnChooserLoad). */
  isColumnChooser?: boolean;
  /** Initial GridStateDto.layoutEnum (set by gridRender if not yet set); defaults to GridLayoutEnum.Table. */
  layoutEnum?: GridLayoutEnum;
  /** Columns of each form row in the form layout, side by side (a column may repeat); defaults to one form row per rendered column. */
  formRows?: GridConfigColumnDto[][];
  /** Grid setting (GridDto.setting). */
  setting?: GridSettingDto;
  /** Extra toolbar controls, rendered after the standard ones (Column Chooser, Delete and Layout). */
  toolbarControls?: GridControlDto[];
  /** Extra row buttons (GridControlEnum.Button, sending GridCommandEnum.Control with controlName name and the row's rowIndex), rendered after the row's Delete button. */
  rowButtons?: GridConfigRowButtonDto[];
  /** If true, no Delete: no row Delete buttons, no toolbar Delete button and no multi select checkboxes (unless isSelectMulti), and gridDataLoad ignores delete commands. */
  isDeleteHide?: boolean;
  /** Multi select checkboxes; defaults to !isDeleteHide. True with isDeleteHide: checkboxes without Delete (e.g. a lookup). */
  isSelectMulti?: boolean;
  /** If true, no toolbar (Column Chooser, Delete, Layout and toolbarControls), e.g. a lookup. */
  isToolbarHide?: boolean;
  /** If true, no filter and sort: no find row and stackbar, and header cells without columnName (clicking them doesn't sort and they have no filter button). */
  isFilterSortHide?: boolean;
  /** If true, no navigator (New, Save, Reload, pager), e.g. a read-only preview showing all rows. */
  isNavigatorHide?: boolean;
  /** Controls of the footer row below the navigator (e.g. a lookup's Ok and Cancel buttons); no footer if not set. */
  footerControls?: GridControlDto[];
}

/** A row button of GridConfigDto.rowButtons. */
export interface GridConfigRowButtonDto {
  /** controlName of the GridCommandEnum.Control it sends. */
  name: string;
  text: string;
  /** Whether a row has the button; defaults to every row. */
  isVisible?: (row: object) => boolean;
}
