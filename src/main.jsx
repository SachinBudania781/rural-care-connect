import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CheckCircle2, ChevronRight, LogIn } from 'lucide-react';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import { api, Brand, ErrorMessage, Hint, roles, Shell } from './shared';
import { AnmWorkspace, PatientWorkspace } from './people';
import { DoctorWorkspace, LabWorkspace } from './clinician';
import './styles.css';

const mainRoles = ['patient', 'doctor', 'anm', 'lab'];
const currentPortal = () => window.location.pathname.split('/')[1];

function Entry({ enter, busy, error, demoMode }) {
  const selectedRole = roles[currentPortal()];
  return <main className="entry">
    <header className="entry-header"><Brand /><span className="entry-demo">Campus to Cloud · Demo</span></header>
    <div className="entry-content">
      <div className="entry-intro">
        <h1>{selectedRole ? selectedRole.name + ' workspace' : 'Primary care, from clinic to home'}</h1>
        <p>{selectedRole ? selectedRole.summary : 'Appointments, test results and home follow-ups in one shared record.'}</p>
      </div>
      <ErrorMessage>{error}</ErrorMessage>
      {!demoMode && <p className="entry-notice">Demo access is disabled.</p>}
      <div className="entry-grid" aria-label="Open a workspace">
        {mainRoles.map((id) => {
          const RoleIcon = roles[id].icon;
          return <button key={id} type="button" className="portal-card" disabled={busy || !demoMode} onClick={() => enter(id)}>
            <span className="entry-icon"><RoleIcon size={22} aria-hidden /></span>
            <span className="portal-card-text"><strong>{roles[id].name}</strong><span>{roles[id].summary}</span></span>
            <ChevronRight size={19} aria-hidden />
          </button>;
        })}
      </div>
      <div className="entry-bottom">
        <button type="button" className="button entry-family" disabled={busy || !demoMode} onClick={() => enter('family')}><LogIn size={16} aria-hidden /> Open as family member</button>
        <span>All patient records in this demo are fictional.</span>
      </div>
    </div>
  </main>;
}

function Workspace({ user, leave }) {
  const [page, setPage] = useState(roles[user.role].pages[0][0]);
  const [state, setState] = useState(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState('');
  const refresh = useCallback(async () => {
    const next = await api('/workspace');
    if (next.user.id !== user.id) {
      setState(null);
      throw new Error('This browser is now signed into a different workspace. Switch workspace to continue.');
    }
    setState(next);
    setLoadError('');
  }, [user.id]);

  useEffect(() => {
    const load = () => refresh().catch((error) => setLoadError(error.message));
    load();
    const interval = setInterval(load, 20_000);
    return () => clearInterval(interval);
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
    await refresh().catch((error) => setLoadError(error.message));
  }
  const View = { patient: PatientWorkspace, family: PatientWorkspace, doctor: DoctorWorkspace, anm: AnmWorkspace, lab: LabWorkspace }[user.role];
  return <Shell user={user} page={page} go={go} logout={leave}>
    <ErrorMessage>{loadError}</ErrorMessage>
    {state ? <View state={state} page={page} go={go} commit={commit} version={version} /> : !loadError && <Hint>Loading workspace…</Hint>}
    {notice && <div className={`toast toast-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
      {notice.type === 'success' && <CheckCircle2 size={19} aria-hidden />}<span>{notice.message}</span>
      <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)}>×</button>
    </div>}
  </Shell>;
}

function App() {
  const [user, setUser] = useState(null);
  const [demoMode, setDemoMode] = useState(true);
  const [booting, setBooting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/session').then((result) => {
      setDemoMode(result.demoMode);
      if (result.user?.role === currentPortal()) setUser(result.user);
    }).catch((err) => setError(err.message)).finally(() => setBooting(false));
  }, []);
  async function enter(account) {
    setBusy(true);
    setError('');
    try {
      const result = await api('/session/demo', 'POST', { account });
      window.history.replaceState(null, '', '/' + result.user.role);
      setUser(result.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function leave() {
    try {
      await api('/session', 'DELETE');
    } catch {
      // The server may have already expired the session.
    } finally {
      window.history.replaceState(null, '', '/');
      setUser(null);
    }
  }
  if (booting) return <main className="loading">Loading Rural Care Connect…</main>;
  return user ? <Workspace key={user.id} user={user} leave={leave} />
    : <Entry enter={enter} busy={busy} error={error} demoMode={demoMode} />;
}

createRoot(document.getElementById('root')).render(<App />);
