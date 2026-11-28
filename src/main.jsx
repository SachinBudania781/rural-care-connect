import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CheckCircle2 } from 'lucide-react';
import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-devanagari';
import '@fontsource-variable/noto-sans-bengali';
import '@fontsource-variable/noto-sans-tamil';
import { api, ErrorMessage, Hint, navCounts, roles, Shell } from './shared';
import { AnmWorkspace, PatientWorkspace } from './people';
import { DoctorWorkspace, LabWorkspace } from './clinician';
import Login from './Login';
import { currentPortal, portalForRole, portals } from './portals';
import { LanguageProvider, translate as t, useLanguage } from './i18n';
import './styles.css';

function Workspace({ portal, user, leave, signOutError }) {
  const [page, setPage] = useState(roles[user.role].pages[0][0]);
  const [state, setState] = useState(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState('');
  const requestId = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const next = await api('/workspace');
      if (request !== requestId.current) return;
      if (next.user.id !== user.id) {
        setState(null);
        throw new Error(t('This browser is signed into a different account. Sign in again to continue.'));
      }
      setState(next);
      setLoadError('');
    } catch (error) {
      if (request !== requestId.current) return;
      if (error.status === 401) setState(null);
      setLoadError(error.message);
    }
  }, [user.id]);

  useEffect(() => {
    const onVisibilityChange = () => { if (!document.hidden) refresh(); };
    refresh();
    const interval = setInterval(refresh, 20_000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      requestId.current += 1;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [refresh]);
  useEffect(() => {
    if (notice?.type !== 'success') return undefined;
    const timeout = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timeout);
  }, [notice]);

  const go = (next) => {
    setPage(next);
    window.scrollTo({ top: 0 });
  };
  async function commit(action, message) {
    try {
      if (action) await action();
      setNotice({ type: 'success', message });
    } catch (error) {
      setNotice({ type: 'error', message: error.message });
      return;
    }
    setVersion((previous) => previous + 1);
    await refresh();
  }
  const View = { patient: PatientWorkspace, family: PatientWorkspace, doctor: DoctorWorkspace, anm: AnmWorkspace, lab: LabWorkspace }[user.role];
  return <Shell portal={portal} user={user} page={page} go={go} logout={leave} counts={navCounts(user.role, state)}>
    <ErrorMessage>{loadError || signOutError}</ErrorMessage>
    {state ? <View state={state} page={page} go={go} commit={commit} version={version} /> : !loadError && <Hint>{t('Loading workspace…')}</Hint>}
    {notice && <div className={`toast toast-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
      {notice.type === 'success' && <CheckCircle2 size={19} aria-hidden />}<span>{notice.message}</span>
      <button type="button" aria-label={t('Dismiss message')} onClick={() => setNotice(null)}>×</button>
    </div>}
  </Shell>;
}

function App({ portal }) {
  useLanguage();
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/session').then((result) => {
      if (result.user && portalForRole(result.user.role) === portal) setUser(result.user);
    }).catch((err) => setError(err.message)).finally(() => setBooting(false));
  }, [portal]);
  useEffect(() => {
    document.title = user ? portals[portal].name : `Sign in · ${portals[portal].name}`;
  }, [portal, user]);
  async function enter(credentials) {
    setError('');
    const result = await api('/session', 'POST', { ...credentials, portal });
    setUser(result.user);
  }
  async function leave() {
    try {
      await api('/session', 'DELETE');
    } catch (error) {
      if (error.status !== 401) {
        setError(error.message);
        return;
      }
    }
    setError('');
    setUser(null);
  }
  if (booting) return <main className="loading">Loading {portals[portal].name}…</main>;
  return user ? <Workspace key={user.id} portal={portal} user={user} leave={leave} signOutError={error} />
    : <Login portal={portal} signIn={enter} startupError={error} />;
}

createRoot(document.getElementById('root')).render(<LanguageProvider><App portal={currentPortal()} /></LanguageProvider>);
