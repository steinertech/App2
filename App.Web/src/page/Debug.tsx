import { useState } from 'react';
import { userRequest, useAppState } from '../AppState.tsx';
import { addAlert, addProgress, useEffectOnce } from '../util/util-main.ts';
import { UserRequestEnum } from '../../../App.Server/dto/shared/user-request-dto.ts';
import { AlertEnum } from '../../../App.Server/dto/shared/alert-dto.ts';
import Grid from '../Grid.tsx';
import { resolveGrid, useGridStore } from '../GridStore.tsx';
import { GRID_PLANE_INDEX_DIALOG } from '../../../App.Server/dto/shared/grid-dto.ts';
import { buttonPrimaryClassName } from '../style.ts';

export default function Debug() {
  const [result, setResult] = useState('');
  const { gridPlaneDto, load } = useGridStore();
  const { progress } = useAppState();

  useEffectOnce(() => {
    void load('debug');
  }, [load]);

  // Delete confirmation, opened by the server at GridPlaneDto.grids[0].planes[1].grids[0].
  const modalPath = [0, GRID_PLANE_INDEX_DIALOG, 0];
  const isModal = resolveGrid(gridPlaneDto.grids, modalPath) !== undefined;

  const handleSessionClick = async () => {
    try {
      const data = await userRequest({ requestEnum: UserRequestEnum.Session });
      setResult(JSON.stringify(data, null, 2));
    } catch {
      setResult('Error fetching user-session');
    }
  };

  const handleProgressClick = () => {
    // Toggles the progress bar on and off.
    addProgress(progress === 0 ? 1 : -progress);
  };

  return (
    <div>
      <h1>Debug</h1>
      <button onClick={handleSessionClick} className={buttonPrimaryClassName}>
        Session
      </button>
      <button onClick={handleProgressClick} className={`${buttonPrimaryClassName} mt-2`}>
        Progress
      </button>
      <button onClick={() => addAlert(AlertEnum.Success, 'Data has ben saved.')} className={`${buttonPrimaryClassName} mt-2`}>
        Success
      </button>
      <button onClick={() => addAlert(AlertEnum.Error, 'Hello error!')} className={`${buttonPrimaryClassName} mt-2`}>
        Error
      </button>
      <label className="mt-4 block whitespace-pre-wrap">{result}</label>
      <div className="mt-4">
        <Grid path={[0]} />
      </div>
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
