import { useEffectOnce } from '../util/util-main.ts';
import Grid from '../Grid.tsx';
import { resolveGrid, useGridStore } from '../GridStore.tsx';
import { GRID_PLANE_INDEX_DIALOG } from '../../../App.Server/dto/shared/grid-dto.ts';

export default function Schema() {
  const { gridPlaneDto, load } = useGridStore();

  // The server redirects to the Sign In page if the user isn't signed in (or the session expired).
  useEffectOnce(() => {
    void load('schema');
  }, [load]);

  // Delete confirmation, opened by the server at GridPlaneDto.grids[0].planes[1].grids[0].
  const modalPath = [0, GRID_PLANE_INDEX_DIALOG, 0];
  const isModalOpen = resolveGrid(gridPlaneDto.grids, modalPath) !== undefined;

  return (
    <div>
      <h1>Schema</h1>
      <Grid path={[0]} />
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <Grid path={modalPath} />
          </div>
        </div>
      )}
    </div>
  );
}
