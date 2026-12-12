import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiFetch, appStateBridgeSet, useEffectOnce } from './util/util-main.ts';
import { languageFromPathname, withLanguagePrefix } from './util/util-i18n.ts';
import { UserRequestEnum, type UserRequestDto, type UserResponseDto } from '../../App.Server/dto/shared/user-request-dto.ts';
import type { AlertDto } from '../../App.Server/dto/shared/alert-dto.ts';

export function userRequest(dto: UserRequestDto) {
  return apiFetch<UserResponseDto | null>('user', dto, { credentials: 'include' });
}

export interface AppStateValue {
  /** Progress counter; the progress bar in NavState animates while it is > 0. */
  progress: number;
  /** Open alert messages; NavState shows the top (first) one. */
  alertList: AlertDto[];
  domainName: string;
  email: string;
  projectName: string;
  /** True while the session has a signed in user. */
  isSignIn: boolean;
  /** Removes the top alert message, so the next one is shown. */
  removeAlert: () => void;
}

const AppStateContext = createContext<AppStateValue | undefined>(undefined);

/**
 * Holds the app wide state (progress, alerts, session) shown by Nav and NavState. Mounted above the routes (inside the router),
 * so it survives a language switch. The plain functions of util-main (apiFetch, addAlert, addProgress, redirect) reach it
 * through the bridge registered here.
 */
export function AppStateProvider({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState(0);
  const [alertList, setAlertList] = useState<AlertDto[]>([]);
  const [session, setSession] = useState({ domainName: '', email: '', projectName: '' });

  const fetchSession = useCallback(async () => {
    try {
      const data = await userRequest({ requestEnum: UserRequestEnum.Session });
      setSession({ domainName: data?.domainName ?? '', email: data?.email ?? '', projectName: data?.projectName ?? '' });
    } catch {
      setSession({ domainName: '', email: '', projectName: '' });
    }
  }, []);

  useEffectOnce(() => {
    void fetchSession();
  }, [fetchSession]);

  // redirect() navigates with the language prefix of the current location; the ref keeps the bridge stable.
  const navigate = useNavigate();
  const language = languageFromPathname(useLocation().pathname);
  const redirectRef = useRef((url: string) => navigate(withLanguagePrefix(url, language)));
  redirectRef.current = (url: string) => navigate(withLanguagePrefix(url, language));

  // A layout effect, so the bridge is registered before the pages' (passive) mount effects call apiFetch.
  useLayoutEffect(() => {
    appStateBridgeSet({
      addProgress: (delta) => setProgress((value) => value + delta),
      addAlert: (alertDto) => setAlertList((list) => [...list, alertDto]),
      redirect: (url) => redirectRef.current(url),
      sessionChanged: () => void fetchSession(),
    });
    return () => appStateBridgeSet(undefined);
  }, [fetchSession]);

  const removeAlert = useCallback(() => setAlertList((list) => list.slice(1)), []);

  const value = useMemo<AppStateValue>(
    () => ({ progress, alertList, ...session, isSignIn: !!session.email, removeAlert }),
    [progress, alertList, session, removeAlert],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const appState = useContext(AppStateContext);
  if (!appState) {
    throw new Error('useAppState must be used within an AppStateProvider');
  }
  return appState;
}
