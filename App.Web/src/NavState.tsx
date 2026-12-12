import { useAppState } from './AppState.tsx';
import { AlertEnum } from '../../App.Server/dto/shared/alert-dto.ts';

const alertClassName: Record<AlertEnum, string> = {
  [AlertEnum.Success]: 'border-green-300 bg-green-100 text-green-800',
  [AlertEnum.Info]: 'border-blue-300 bg-blue-100 text-blue-800',
  [AlertEnum.Warning]: 'border-yellow-300 bg-yellow-100 text-yellow-800',
  [AlertEnum.Error]: 'border-red-300 bg-red-100 text-red-800',
};

export default function NavState() {
  const { domainName, email, projectName, progress, alertList, removeAlert } = useAppState();

  const alert = alertList[0];

  return (
    <div className={email ? 'bg-sky-200' : undefined}>
      {email && (
        <div className="px-4 py-2">
          {`Domain=${domainName}; Email=${email}; Project=${projectName};`}
        </div>
      )}
      <div className="relative h-1 overflow-hidden bg-sky-200">
        {progress > 0 && <div className="absolute inset-y-0 w-1/3 bg-sky-600 animate-progress" />}
      </div>
      {alert && (
        <div role="alert" className={`flex items-center gap-2 border-t px-4 py-2 ${alertClassName[alert.alertEnum]}`}>
          <span className="font-medium">{alert.alertEnum}:</span>
          <span className="flex-1">{alert.text}</span>
          <span className="rounded-full bg-white/70 px-2 text-sm font-medium" title="Open messages">
            {alertList.length}
          </span>
          <button
            onClick={removeAlert}
            className="cursor-pointer rounded px-2 text-lg leading-none hover:bg-black/10"
            aria-label="Close"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
