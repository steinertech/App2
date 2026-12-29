import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { addAlert, addProgress, apiFetch } from './util/util-main.ts';
import { AlertEnum } from '../../App.Server/dto/shared/alert-dto.ts';
import { resolveGrid, useGridStore } from './GridStore.tsx';
import { buttonBarClassName, buttonBarIconClassName, buttonBarPrimaryClassName, buttonGridClassName, gridLabelClassName, gridModifyCountClassName, gridNavigatorClassName } from './style.ts';
import {
  GridCellEnum,
  GridCommandEnum,
  GridControlEnum,
  type GridCellDto,
  type GridCommandDto,
  type GridControlDto,
  type GridControlModifyDto,
  type GridDto,
  type GridModifyDto,
  type GridPathSegmentDto,
  type GridSettingDto,
  type GridStateDto,
  gridStatePath,
  GRID_PAGE_ROW_COUNT_DEFAULT,
  GRID_PAGE_ROW_COUNTS,
  GRID_PLANE_INDEX_LOOKUP,
  GRID_TABLE_INDEX_DATA,
} from '../../App.Server/dto/shared/grid-dto.ts';
import type { StorageUploadCollectionDto } from '../../App.Server/dto/shared/storage-upload-dto.ts';

interface GridProps {
  /**
   * Address of this GridDto within the recursive GridPlaneDto tree: [gridIndex] for a
   * root grid, or [gridIndex, planesIndex, gridIndex, planesIndex, ...] to reach a GridDto
   * nested under GridDto.planes (e.g. a confirmation dialog opened by a parent grid).
   * planesIndex 0 is the parent's lookup grid (e.g. Column Chooser), rendered by this component as overlay.
   */
  path: number[];
}

/** Paging part of GridStateDto changed by a GridControlEnum.Navigator. */
type GridStatePage = Pick<GridStateDto, 'pageIndex' | 'pageRowCount'>;

/** Previous/Next row buttons of a GridControlEnum.Navigator: move the selected row (GridStateDto.selectedRowIndex) within the rows of the current page. */
interface GridRowStep {
  isPreviousDisabled: boolean;
  isNextDisabled: boolean;
  onStep: (step: -1 | 1) => void;
}

function gridCellClassName(gridCell: GridCellDto, rowSelected: boolean, columnSelected: boolean): string {
  if (gridCell.cellEnum === GridCellEnum.Header || gridCell.cellEnum === GridCellEnum.HeaderStack) {
    return 'font-bold text-white bg-blue-600';
  }
  if (gridCell.cellEnum === GridCellEnum.Search || gridCell.cellEnum === GridCellEnum.SearchStack || gridCell.cellEnum === GridCellEnum.Empty) {
    return 'bg-blue-50';
  }
  if (rowSelected && columnSelected) {
    return 'bg-blue-200';
  }
  if (rowSelected) {
    return 'bg-blue-100';
  }
  return '';
}

function gridControlContent(
  gridControl: GridControlDto,
  key: number,
  gridVersion: number,
  onControlClick: (gridControl: GridControlDto, pathIndex?: number) => void,
  onControlTextChange: (gridControl: GridControlDto, textModified: string) => void,
  pathSegments: GridPathSegmentDto[],
  onNavigatorClick: (commandEnum: GridCommandEnum) => void,
  onPageChange: (statePage: GridStatePage) => void,
  gridState: GridStateDto | undefined,
  gridSetting: GridSettingDto | undefined,
  rowStep: GridRowStep,
  modifyCount: number,
): ReactNode {
  if (gridControl.controlEnum === GridControlEnum.Navigator) {
    const pageIndex = gridState?.pageIndex ?? 0;
    const pageCount = gridState?.pageCount ?? 0;
    return (
      <div key={key} className={gridNavigatorClassName}>
        <span className="flex items-center gap-2">
          {!gridSetting?.isNewHide && (
            <button type="button" onClick={() => onNavigatorClick(GridCommandEnum.New)} className={buttonBarPrimaryClassName}>
              + New
            </button>
          )}
          <button type="button" onClick={() => onNavigatorClick(GridCommandEnum.Save)} className={buttonBarClassName}>
            Save
          </button>
          <button type="button" onClick={() => onNavigatorClick(GridCommandEnum.Reload)} className={buttonBarClassName}>
            ⟳ Reload
          </button>
          <button
            type="button"
            aria-label="Previous row"
            title="Previous row"
            disabled={rowStep.isPreviousDisabled}
            onClick={() => rowStep.onStep(-1)}
            className={buttonBarIconClassName}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <path fillRule="evenodd" d="M14.77 12.79a.75.75 0 0 1-1.06-.02L10 8.83l-3.71 3.94a.75.75 0 1 1-1.08-1.04l4.25-4.5a.75.75 0 0 1 1.08 0l4.25 4.5a.75.75 0 0 1-.02 1.06Z" clipRule="evenodd" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Next row"
            title="Next row"
            disabled={rowStep.isNextDisabled}
            onClick={() => rowStep.onStep(1)}
            className={buttonBarIconClassName}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" />
            </svg>
          </button>
          {/* Number of changed cells not yet saved (GridDto.modifies). Last in the group, so the buttons don't move when it appears. */}
          <span role="status" className={gridModifyCountClassName}>
            {modifyCount > 0 && `${modifyCount} unsaved ${modifyCount === 1 ? 'change' : 'changes'}`}
          </span>
        </span>
        <span className="flex items-center gap-1">
          <label className="flex items-center gap-1">
            Rows per page:
            <select
              value={gridState?.pageRowCount ?? GRID_PAGE_ROW_COUNT_DEFAULT}
              onChange={(event) => onPageChange({ pageIndex: 0, pageRowCount: Number(event.target.value) })}
              className="cursor-pointer rounded-md border border-gray-300 bg-white px-1 py-0.5"
            >
              {GRID_PAGE_ROW_COUNTS.map((pageRowCount) => (
                <option key={pageRowCount} value={pageRowCount}>
                  {pageRowCount}
                </option>
              ))}
            </select>
          </label>
          <span className="ml-3 mr-1 tabular-nums">
            Page {pageCount === 0 ? 0 : pageIndex + 1} of {pageCount}
          </span>
          <button
            type="button"
            aria-label="Previous page"
            title="Previous page"
            disabled={pageIndex <= 0}
            onClick={() => onPageChange({ pageIndex: pageIndex - 1 })}
            className={buttonBarIconClassName}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 0 1-.02 1.06L8.83 10l3.94 3.71a.75.75 0 1 1-1.04 1.08l-4.5-4.25a.75.75 0 0 1 0-1.08l4.5-4.25a.75.75 0 0 1 1.06.02Z" clipRule="evenodd" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Next page"
            title="Next page"
            disabled={pageIndex >= pageCount - 1}
            onClick={() => onPageChange({ pageIndex: pageIndex + 1 })}
            className={buttonBarIconClassName}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.17 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z" clipRule="evenodd" />
            </svg>
          </button>
        </span>
      </div>
    );
  }
  if (gridControl.controlEnum === GridControlEnum.Edit) {
    return (
      <input
        key={`${key}-${gridVersion}`}
        type="text"
        defaultValue={gridControl.text}
        onChange={(event) => onControlTextChange(gridControl, event.target.value)}
      />
    );
  }
  if (gridControl.controlEnum === GridControlEnum.Path) {
    return (
      <nav key={key} className="inline-flex items-center gap-1">
        <button type="button" onClick={() => onControlClick(gridControl, -1)} className="text-blue-600 hover:underline">
          Root
        </button>
        {pathSegments.map((pathSegment, pathIndex) => (
          <span key={pathIndex} className="inline-flex items-center gap-1">
            <span>/</span>
            <button type="button" onClick={() => onControlClick(gridControl, pathIndex)} className="text-blue-600 hover:underline">
              {pathSegment.text}
            </button>
          </span>
        ))}
      </nav>
    );
  }
  if (
    gridControl.controlEnum === GridControlEnum.Button ||
    gridControl.controlEnum === GridControlEnum.ButtonUpload ||
    gridControl.controlEnum === GridControlEnum.ButtonColumnChooser ||
    gridControl.controlEnum === GridControlEnum.ButtonLayout ||
    gridControl.controlEnum === GridControlEnum.ButtonCancel ||
    gridControl.controlEnum === GridControlEnum.ButtonOk
  ) {
    return (
      <button
        key={key}
        type="button"
        disabled={gridControl.isDisabled === true}
        onClick={() => onControlClick(gridControl)}
        className={buttonGridClassName}
      >
        {gridControl.text}
      </button>
    );
  }
  if (gridControl.controlEnum === GridControlEnum.Label) {
    return <span key={key}>{gridControl.text}</span>;
  }
  if (gridControl.controlEnum === GridControlEnum.Image) {
    return <img key={key} src={gridControl.imageUrl} alt={gridControl.text ?? ''} className="max-w-full" />;
  }
  return null;
}

function gridCellContent(
  gridCell: GridCellDto,
  gridVersion: number,
  onControlClick: (gridControl: GridControlDto, pathIndex?: number) => void,
  onControlTextChange: (gridControl: GridControlDto, textModified: string) => void,
  onTextChange: (gridCell: GridCellDto, textModified: string) => void,
  onSelectMultiChange: (rowIndex: number, checked: boolean) => void,
  selectedMultis: boolean[],
  pathSegments: GridPathSegmentDto[],
  onNavigatorClick: (commandEnum: GridCommandEnum) => void,
  onPageChange: (statePage: GridStatePage) => void,
  onSearchChange: (gridCell: GridCellDto, text: string) => void,
  gridState: GridStateDto | undefined,
  gridSetting: GridSettingDto | undefined,
  onFilterMultiClick: (gridCell: GridCellDto) => void,
  rowStep: GridRowStep,
  modifyCount: number,
): ReactNode {
  let content: ReactNode;
  if (gridCell.cellEnum === GridCellEnum.Control) {
    content = (gridCell.controls ?? []).map((gridControl, index) =>
      gridControlContent(gridControl, index, gridVersion, onControlClick, onControlTextChange, pathSegments, onNavigatorClick, onPageChange, gridState, gridSetting, rowStep, modifyCount),
    );
  } else if (gridCell.cellEnum === GridCellEnum.Empty) {
    content = null;
  } else if (gridCell.cellEnum === GridCellEnum.Edit) {
    content = (
      <input
        key={gridVersion}
        type="text"
        placeholder={gridCell.placeholder}
        defaultValue={gridCell.text}
        onChange={(event) => onTextChange(gridCell, event.target.value)}
        className="w-full"
      />
    );
  } else if (gridCell.cellEnum === GridCellEnum.Select) {
    // Empty entry to clear the value; the current text is kept as an entry even if it is no longer one of the options.
    const options = [...new Set(['', gridCell.text ?? '', ...(gridCell.options ?? [])])];
    content = (
      <select
        key={gridVersion}
        defaultValue={gridCell.text ?? ''}
        onChange={(event) => onTextChange(gridCell, event.target.value)}
        className="w-full cursor-pointer"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  } else if (gridCell.cellEnum === GridCellEnum.Search || gridCell.cellEnum === GridCellEnum.SearchStack) {
    const filters = (gridCell.cellEnum === GridCellEnum.SearchStack ? gridState?.filterStacks : gridState?.filters) ?? {};
    // Keyed by columnName (not gridVersion) so the input keeps focus and caret across the Reload each change sends.
    content = (
      <input
        key={`search-${gridCell.columnName ?? ''}`}
        type="text"
        placeholder={gridCell.placeholder}
        defaultValue={(gridCell.columnName !== undefined ? filters[gridCell.columnName] : undefined) ?? gridCell.text}
        onChange={(event) => onSearchChange(gridCell, event.target.value)}
        className="w-full"
      />
    );
  } else if (gridCell.cellEnum === GridCellEnum.Header || gridCell.cellEnum === GridCellEnum.HeaderStack) {
    const arrow = gridCell.isSortAsc === true ? ' ↑' : gridCell.isSortAsc === false ? ' ↓' : '';
    content = (
      <span className="flex items-center justify-between gap-2">
        <span>{`${gridCell.text ?? ''}${arrow}`}</span>
        {gridCell.cellEnum === GridCellEnum.Header && gridCell.columnName !== undefined && (
          <button
            type="button"
            aria-label="Filter"
            title="Filter"
            onClick={(event) => {
              // Don't also trigger the header's Sort.
              event.stopPropagation();
              onFilterMultiClick(gridCell);
            }}
            className="cursor-pointer px-1 font-normal hover:text-blue-200"
          >
            ▼
          </button>
        )}
      </span>
    );
  } else if (gridCell.cellEnum === GridCellEnum.Label) {
    content = <span className={gridLabelClassName}>{gridCell.text}</span>;
  } else {
    content = gridCell.text;
  }

  if (gridCell.isSelectMulti && gridCell.rowIndex !== undefined) {
    const rowIndex = gridCell.rowIndex;
    return (
      <span className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={selectedMultis[rowIndex] ?? false}
          onChange={(event) => onSelectMultiChange(rowIndex, event.target.checked)}
        />
        <span className="flex-1">{content}</span>
      </span>
    );
  }

  return content;
}

/** Remounts GridContent whenever a GridPatchEnum.Grid patch replaces its root grid, so its local state (e.g. unsaved modifies, selected row) and inputs start from the new grid. */
export default function Grid({ path }: GridProps) {
  const { gridReplaceCounts } = useGridStore();
  return <GridContent key={gridReplaceCounts[path[0] ?? 0] ?? 0} path={path} />;
}

function GridContent({ path }: GridProps) {
  const { gridPlaneDto, gridVersion: gridVersionPlane, gridReloadCounts, sendCommand, sendPatch, setState, closePlane } = useGridStore();
  // Both only increase, so the sum changes on a plane reload (sendCommand) and on a reload of this grid only (isReloadPatch).
  const gridVersion = gridVersionPlane + (gridReloadCounts[path[0] ?? 0] ?? 0);

  const grid = resolveGrid(gridPlaneDto.grids, path);
  const gridTables = grid?.tables ?? [];
  const [modifies, setModifies] = useState<GridModifyDto[]>([]);
  // Every load renders the inputs from the server's texts again and may change the rowIndex of the rows: discard the unsaved modifies. A failed call (e.g. a rejected Save) doesn't change gridVersion and keeps them.
  const [modifiesGridVersion, setModifiesGridVersion] = useState(gridVersion);
  if (modifiesGridVersion !== gridVersion) {
    setModifiesGridVersion(gridVersion);
    setModifies([]);
  }
  const [controlModifies, setControlModifies] = useState<GridControlModifyDto[]>(grid?.controlModifies ?? []);
  // Read from the store (not local state) so they follow server changes, e.g. cleared after DeleteMulti, or the first row selected by the server.
  const rowIndexSelected = grid?.state?.selectedRowIndex;
  const selectedMultis = grid?.state?.selectedMultis ?? [];
  const selectedColumnName = grid?.state?.selectedColumnName;

  const handleSelectMultiChange = async (rowIndex: number, checked: boolean) => {
    const next = [...selectedMultis];
    next[rowIndex] = checked;

    const state = { ...grid?.state, selectedMultis: next };
    if (grid?.setting?.isSelectMultiPatch !== true) {
      setState(path, state);
      return;
    }
    const gridCommand: GridCommandDto = { commandEnum: GridCommandEnum.SelectMulti, rowIndex };
    await sendPatch(path, { command: gridCommand, state });
  };

  const handleTextChange = (gridCell: GridCellDto, textModified: string) => {
    // An existing row is identified by its rowKey, since the rows on the server may have changed since the load; a new row has none.
    const rowKey = gridCell.isNew !== true && gridCell.rowIndex !== undefined ? grid?.state?.rowKeys?.[gridCell.rowIndex] : undefined;
    setModifies((prev) => {
      const filtered = prev.filter(
        (modify) =>
          !(
            modify.cellEnum === gridCell.cellEnum &&
            modify.columnName === gridCell.columnName &&
            modify.rowKey === rowKey &&
            (rowKey !== undefined || modify.rowIndex === gridCell.rowIndex)
          ),
      );

      if (gridCell.text === textModified) {
        return filtered;
      }

      const modify: GridModifyDto = { textModified };
      if (gridCell.cellEnum !== undefined) {
        modify.cellEnum = gridCell.cellEnum;
      }
      if (gridCell.columnName !== undefined) {
        modify.columnName = gridCell.columnName;
      }
      if (gridCell.rowIndex !== undefined) {
        modify.rowIndex = gridCell.rowIndex;
      }
      if (rowKey !== undefined) {
        modify.rowKey = rowKey;
      }
      if (gridCell.text !== undefined) {
        modify.text = gridCell.text;
      }
      if (gridCell.isNew !== undefined) {
        modify.isNew = gridCell.isNew;
      }

      return [...filtered, modify];
    });
  };

  const handleControlTextChange = (gridControl: GridControlDto, textModified: string) => {
    setControlModifies((prev) => {
      const filtered = prev.filter(
        (controlModify) => !(controlModify.controlName === gridControl.name && controlModify.rowIndex === gridControl.rowIndex),
      );

      if ((gridControl.text ?? '') === textModified) {
        return filtered;
      }

      const controlModify: GridControlModifyDto = { textModified };
      if (gridControl.name !== undefined) {
        controlModify.controlName = gridControl.name;
      }
      if (gridControl.rowIndex !== undefined) {
        controlModify.rowIndex = gridControl.rowIndex;
      }
      if (gridControl.text !== undefined) {
        controlModify.text = gridControl.text;
      }

      return [...filtered, controlModify];
    });
  };

  /**
   * Sends a command with the current controlModifies. Afterwards the GridControlEnum.Edit inputs are re-rendered from GridControlDto.text (gridVersion changes), so controlModifies is cleared.
   * If the server call failed, the inputs keep their text and so controlModifies is kept, to be sent again. Returns true if the server call succeeded.
   */
  const sendGridCommand = async (override: GridDto): Promise<boolean> => {
    const result = await sendCommand(path, { ...override, controlModifies });
    if (result === undefined) {
      return false;
    }
    setControlModifies([]);
    return true;
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const selectedFiles = Array.from(input.files ?? []);
    input.value = ''; // Allow selecting the same files again.
    if (selectedFiles.length === 0) {
      return;
    }

    // Keep the progress bar shown until every file is uploaded to blob storage (not an /api call, so not counted by apiFetch).
    addProgress(1);
    try {
      const storageUploadCollectionDto: StorageUploadCollectionDto = {
        path: gridStatePath(grid?.state),
        files: selectedFiles.map((file) => ({ fileName: file.name })),
      };
      const storageUploadCollection = await apiFetch<StorageUploadCollectionDto>('storage-upload', storageUploadCollectionDto);
      if (storageUploadCollection === undefined) {
        return;
      }

      // Upload every selected file directly to blob storage via its presigned fileUrl.
      // Each file is handled on its own: a failed one (e.g. too big, network error) gets an Error alert, the others still upload.
      await Promise.all(
        (storageUploadCollection.files ?? []).map(async (storageUpload, index) => {
          const file = selectedFiles[index];
          if (storageUpload.fileUrl === undefined || file === undefined) {
            return;
          }
          try {
            const uploadResponse = await fetch(storageUpload.fileUrl, { method: 'PUT', body: file });
            if (!uploadResponse.ok) {
              // statusText is empty over HTTP/2, so it's only appended when present.
              const status = [uploadResponse.status, uploadResponse.statusText].filter(Boolean).join(' ');
              addAlert(AlertEnum.Error, `Upload of ${file.name} failed (${status})`);
            }
          } catch {
            addAlert(AlertEnum.Error, `Upload of ${file.name} failed (no response from server)`);
          }
        }),
      );

      // Reload even if some uploads failed, so the ones that succeeded are shown.
      await handleReloadClick();
    } finally {
      addProgress(-1);
    }
  };

  const handleControlClick = async (gridCell: GridCellDto, gridControl: GridControlDto, pathIndex?: number) => {
    if (gridControl.controlEnum === GridControlEnum.ButtonUpload) {
      fileInputRef.current?.click();
      return;
    }
    if (gridControl.controlEnum === GridControlEnum.ButtonColumnChooser) {
      await handleColumnChooserClick();
      return;
    }
    if (gridControl.controlEnum === GridControlEnum.ButtonLayout) {
      await sendGridCommand({ command: { commandEnum: GridCommandEnum.Layout } });
      return;
    }
    if (gridControl.controlEnum === GridControlEnum.ButtonCancel) {
      closePlane(path);
      return;
    }
    if (gridControl.controlEnum === GridControlEnum.ButtonOk) {
      await handleOkClick();
      return;
    }

    const gridCommand: GridCommandDto = { commandEnum: GridCommandEnum.Control };
    if (gridControl.rowIndex !== undefined) {
      gridCommand.rowIndex = gridControl.rowIndex;
    }
    if (pathIndex !== undefined) {
      gridCommand.pathIndex = pathIndex;
    }
    if (gridCell.columnName !== undefined) {
      gridCommand.columnName = gridCell.columnName;
    }
    if (gridControl.name !== undefined) {
      gridCommand.controlName = gridControl.name;
    }

    await sendGridCommand({ command: gridCommand });
  };

  /** Filter, sort or paging changed, so the rows shown change: clears the selected row (and column) and the multi select checkboxes. */
  const resetSelection = () => {
    setState(path, { selectedRowIndex: undefined, selectedColumnName: undefined, selectedMultis: undefined });
  };

  const handleHeaderClick = async (gridCell: GridCellDto) => {
    if (gridCell.columnName === undefined) {
      return;
    }
    if (gridCell.cellEnum === GridCellEnum.HeaderStack) {
      // Only sorts within each document of the stack layout, so the selection is kept.
      await sendGridCommand({ command: { commandEnum: GridCommandEnum.SortStack, columnName: gridCell.columnName } });
      return;
    }
    resetSelection();
    const gridCommand: GridCommandDto = { commandEnum: GridCommandEnum.Sort, columnName: gridCell.columnName };
    await sendGridCommand({ command: gridCommand });
  };

  /** Triangle down button of a GridCellEnum.Header: sends GridCommandEnum.FilterMulti for its column to /api/grid-patch (which returns a GridPatchEnum.Lookup patch). */
  const handleFilterMultiClick = async (gridCell: GridCellDto) => {
    if (gridCell.columnName === undefined) {
      return;
    }
    const gridCommand: GridCommandDto = { commandEnum: GridCommandEnum.FilterMulti, columnName: gridCell.columnName };
    await sendPatch(path, { command: gridCommand });
  };

  /**
   * GridSettingDto.isReloadPatch: reloads only this grid via /api/grid-patch; otherwise the whole plane. Like every load it discards the unsaved modifies (see modifiesGridVersion).
   */
  const handleReloadClick = async () => {
    if (grid?.setting?.isReloadPatch === true) {
      if ((await sendPatch(path, { command: { commandEnum: GridCommandEnum.Reload }, controlModifies })) !== undefined) {
        setControlModifies([]);
      }
      return;
    }
    await sendGridCommand({ command: { commandEnum: GridCommandEnum.Reload } });
  };

  /**
   * Click on a data cell: selects its row and its column (GridStateDto.selectedRowIndex and selectedColumnName, sent with the next command).
   * Sends GridCommandEnum.Select once if the row changed (GridSettingDto.isSelectPatch) or the column changed (GridSettingDto.isSelectColumnPatch).
   */
  const handleCellSelect = async (rowIndex: number, columnName: string | undefined) => {
    const isColumnChanged = columnName !== selectedColumnName;
    const isRowChanged = rowIndex !== rowIndexSelected;
    if (isColumnChanged || isRowChanged) {
      setState(path, { selectedRowIndex: rowIndex, selectedColumnName: columnName });
    }
    if ((isRowChanged && grid?.setting?.isSelectPatch === true) || (isColumnChanged && grid?.setting?.isSelectColumnPatch === true)) {
      await sendPatch(path, {
        command: { commandEnum: GridCommandEnum.Select, rowIndex },
        state: { ...grid.state, selectedRowIndex: rowIndex, selectedColumnName: columnName },
      });
    }
  };

  // rowIndex of every (not new) data row of the current page, in display order.
  const rowIndexes = [
    ...new Set(
      (gridTables[GRID_TABLE_INDEX_DATA]?.rows ?? []).flatMap((gridRow) =>
        (gridRow.cells ?? []).filter((gridCell) => gridCell.rowIndex !== undefined && gridCell.isNew !== true).map((gridCell) => gridCell.rowIndex as number),
      ),
    ),
  ];
  const rowIndexesPosition = rowIndexSelected === undefined ? -1 : rowIndexes.indexOf(rowIndexSelected);

  /** Previous/Next row button of a GridControlEnum.Navigator: selects the row before/after the selected one like a click on it (keeps the selected column); Next without a selected row selects the first row. */
  const handleRowStep = async (step: -1 | 1) => {
    const rowIndex = rowIndexes[rowIndexesPosition === -1 ? 0 : rowIndexesPosition + step];
    if (rowIndex !== undefined) {
      await handleCellSelect(rowIndex, selectedColumnName);
    }
  };

  const rowStep: GridRowStep = {
    isPreviousDisabled: rowIndexesPosition <= 0,
    isNextDisabled: rowIndexesPosition >= rowIndexes.length - 1,
    onStep: (step) => void handleRowStep(step),
  };

  const handleSaveClick = async () => {
    // If saved, the load clears modifies, so the next Save doesn't send (and e.g. insert) them again. A rejected Save keeps them, like the inputs keep their text.
    await sendGridCommand({ command: { commandEnum: GridCommandEnum.Save }, modifies });
  };

  const handleNewClick = async () => {
    await sendGridCommand({ command: { commandEnum: GridCommandEnum.New }, modifies });
  };

  /** Sends GridCommandEnum.Ok, then, only if the server call succeeded, closes the plane containing this grid (in the reloaded data). */
  const handleOkClick = async () => {
    if (await sendGridCommand({ command: { commandEnum: GridCommandEnum.Ok } })) {
      closePlane(path);
    }
  };

  /** Click on a button of a GridControlEnum.Navigator. */
  const handleNavigatorClick = async (commandEnum: GridCommandEnum) => {
    if (commandEnum === GridCommandEnum.Reload) {
      await handleReloadClick();
    } else if (commandEnum === GridCommandEnum.Save) {
      await handleSaveClick();
    } else if (commandEnum === GridCommandEnum.New) {
      await handleNewClick();
    }
  };

  /** Previous/Next button or page size picker of a GridControlEnum.Navigator: changes GridStateDto.pageIndex (and pageRowCount) and sends GridCommandEnum.Reload. */
  const handlePageChange = async (statePage: GridStatePage) => {
    resetSelection();
    setState(path, statePage);
    await handleReloadClick();
  };

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Cancel a pending search Reload when the grid unmounts (e.g. page change).
  useEffect(() => () => clearTimeout(searchTimerRef.current), []);

  /** GridCellEnum.Search or SearchStack text changed: stores it in GridStateDto.filters or filterStacks and (debounced) sends GridCommandEnum.Reload. */
  const handleSearchChange = (gridCell: GridCellDto, text: string) => {
    if (gridCell.columnName === undefined) {
      return;
    }
    const isStack = gridCell.cellEnum === GridCellEnum.SearchStack;
    const filters = { ...(isStack ? grid?.state?.filterStacks : grid?.state?.filters) };
    if (text === '') {
      delete filters[gridCell.columnName];
    } else {
      filters[gridCell.columnName] = text;
    }
    if (isStack) {
      // Only filters within each document of the stack layout, so the page and selection are kept.
      setState(path, { filterStacks: filters });
    } else {
      // Filter changed: back to the first page.
      resetSelection();
      setState(path, { filters, pageIndex: 0 });
    }

    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => void handleReloadClick(), 300);
  };

  /** Sends GridCommandEnum.ColumnChooser to /api/grid-patch (which returns a GridPatchEnum.Lookup patch), so the grid's rows aren't reloaded. */
  const handleColumnChooserClick = async () => {
    await sendPatch(path, { command: { commandEnum: GridCommandEnum.ColumnChooser } });
  };

  return (
    <div>
      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(event) => void handleFileChange(event)} />
      <h1 className="text-4xl font-bold">{grid?.title}</h1>
      {/* One html table per GridDto.tables entry: toolbar, data, navigator and footer. table-fixed: equal column widths, independent of the content. */}
      {gridTables.map((gridTable, tableIndex) => (
        <table key={tableIndex} className="w-full table-fixed">
          <tbody>
            {(gridTable.rows ?? []).map((gridRow, rowIndex) => (
              <tr key={rowIndex}>
                {(gridRow.cells ?? []).map((gridCell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={gridCellClassName(
                      gridCell,
                      gridCell.rowIndex !== undefined && gridCell.rowIndex === rowIndexSelected,
                      gridCell.columnName !== undefined && gridCell.columnName === selectedColumnName,
                    )}
                    onClick={() => {
                      if (gridCell.cellEnum === GridCellEnum.Header || gridCell.cellEnum === GridCellEnum.HeaderStack) {
                        void handleHeaderClick(gridCell);
                      } else if (gridCell.rowIndex !== undefined) {
                        void handleCellSelect(gridCell.rowIndex, gridCell.columnName);
                      }
                    }}
                  >
                    {gridCellContent(
                      gridCell,
                      gridVersion,
                      (gridControl, pathIndex) => handleControlClick(gridCell, gridControl, pathIndex),
                      handleControlTextChange,
                      handleTextChange,
                      handleSelectMultiChange,
                      selectedMultis,
                      grid?.state?.pathSegments ?? [],
                      (commandEnum) => void handleNavigatorClick(commandEnum),
                      (statePage) => void handlePageChange(statePage),
                      handleSearchChange,
                      grid?.state,
                      grid?.setting,
                      (gridCell) => void handleFilterMultiClick(gridCell),
                      rowStep,
                      modifies.length,
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      {/* Lookup grid (e.g. Column Chooser) at planes[0] as overlay; clicking outside it closes it without a server call (like its Cancel button). */}
      {grid?.planes?.[GRID_PLANE_INDEX_LOOKUP]?.grids?.[0] !== undefined && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => closePlane([...path, GRID_PLANE_INDEX_LOOKUP, 0])}
        >
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <Grid path={[...path, GRID_PLANE_INDEX_LOOKUP, 0]} />
          </div>
        </div>
      )}
    </div>
  );
}
