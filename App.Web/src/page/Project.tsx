import { useEffectOnce } from '../util/util-main.ts';
import Grid from '../Grid.tsx';
import { resolveGrid, useGridStore } from '../GridStore.tsx';
import { container } from '../style.ts';

export default function Project() {
  const { gridPlaneDto, load } = useGridStore();

  useEffectOnce(() => {
    void load('project');
  }, [load]);

  // Delete confirmation, opened by the server at GridPlaneDto.grids[0].planes[1].grids[0].
  const modalPath = [0, 1, 0];
  const isModal = resolveGrid(gridPlaneDto.grids, modalPath) !== undefined;

  return (
    <div className={container}>
      <h1>Project</h1>
      <Grid path={[0]} />
      <Grid path={[1]} />
      {isModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <Grid path={modalPath} />
          </div>
        </div>
      )}
    </div>
  );
}
