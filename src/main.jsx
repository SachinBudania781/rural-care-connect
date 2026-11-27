import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CheckCircle2 } from 'lucide-react';
import '@fontsource-variable/inter';
import { api, ErrorMessage, Hint, roles, Shell } from './shared';
import { AnmWorkspace, PatientWorkspace } from './people';
import { DoctorWorkspace, LabWorkspace } from './clinician';
import Login from './Login';
import './styles.css';

const currentPortal = () => window.location.pathname.split('/')[1];

function Workspace({ user, leave, signOutError }) {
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
        throw new Error('This browser is signed into a different account. Sign in again to continue.');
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
  return <Shell user={user} page={page} go={go} logout={leave}>
    <ErrorMessage>{loadError || signOutError}</ErrorMessage>
    {state ? <View state={state} page={page} go={go} commit={commit} version={version} /> : !loadError && <Hint>Loading workspace…</Hint>}
    {notice && <div className={`toast toast-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
      {notice.type === 'success' && <CheckCircle2 size={19} aria-hidden />}<span>{notice.message}</span>
      <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)}>×</button>
    </div>}
  </Shell>;
}

function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/session').then((result) => {
      if (result.user && (!currentPortal() || result.user.role === currentPortal())) setUser(result.user);
    }).catch((err) => setError(err.message)).finally(() => setBooting(false));
  }, []);
  async function enter(credentials) {
    setError('');
    const result = await api('/session', 'POST', credentials);
    window.history.replaceState(null, '', '/' + result.user.role);
    document.title = 'Rural Care Connect · ' + roles[result.user.role].name;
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
  if (booting) return <main className="loading">Loading Rural Care Connect…</main>;
  return user ? <Workspace key={user.id} user={user} leave={leave} signOutError={error} />
    : <Login initialPortal={currentPortal()} signIn={enter} startupError={error} />;
}

createRoot(document.getElementById('root')).render(<App />);
