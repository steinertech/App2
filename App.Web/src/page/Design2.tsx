import { useEffectOnce } from '../util/util-main.ts';
import Grid from '../Grid.tsx';
import { resolveGrid, useGridStore } from '../GridStore.tsx';
import { GRID_PLANE_INDEX_DIALOG } from '../../../App.Server/dto/shared/grid-dto.ts';
import { sidebarRightClassName } from '../style.ts';

// Subpage of Schema.
export default function Design2() {
  const { gridPlaneDto, load } = useGridStore();

  // The server redirects to the Sign In page if the user isn't signed in (or the session expired).
  useEffectOnce(() => {
    void load('design2');
  }, [load]);

  // Delete confirmation, opened by the server at GridPlaneDto.grids[0].planes[1].grids[0] (Design2) or grids[2].planes[1].grids[0] (Design2 Master Detail).
  const modalPath = [[0, GRID_PLANE_INDEX_DIALOG, 0], [2, GRID_PLANE_INDEX_DIALOG, 0]].find((path) => resolveGrid(gridPlaneDto.grids, path) !== undefined);

  return (
    <div>
      <h1>Design2</h1>
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
        <div className="min-w-0 flex-1">
          <Grid path={[0]} />
          <Grid path={[2]} />
          {/* Design2 Form of the selected row, only returned by the server for a Form band. */}
          {gridPlaneDto.grids?.[3] !== undefined && <Grid path={[3]} />}
        </div>
        {/* Properties of the selected row, or of the selected Design2 Form cell. */}
        <aside className={sidebarRightClassName}>
          <Grid path={[1]} />
        </aside>
      </div>
      {modalPath !== undefined && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <Grid path={modalPath} />
          </div>
        </div>
      )}
    </div>
  );
}
