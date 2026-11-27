import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, HeartPulse } from 'lucide-react';
import { Aurora, GlassCross, GlassOrb, useTilt } from './Glass3D';
import { ErrorMessage } from './shared';
import './login.css';

const portals = {
  patient: {
    label: 'Patient', title: 'Patient and family', description: 'Appointments, follow-ups and lab results.',
    identifier: 'Patient or family account ID', color: 'patient', art: 'blue',
    orb: ['#ffe3f1', '#ff9ccf', '#a66bff'],
  },
  doctor: {
    label: 'Doctor', title: 'Doctor workspace', description: 'OPD queue, patient records and home-visit reviews.',
    identifier: 'Doctor account ID', color: 'doctor', art: 'violet',
    orb: ['#f3d9ff', '#a77bff', '#5b3fe0'],
  },
  anm: {
    label: 'ANM', title: 'ANM workspace', description: 'Assisted booking and scheduled home visits.',
    identifier: 'ANM account ID', color: 'staff', art: 'teal',
    orb: ['#d9fff6', '#3fd0b8', '#0f7f8a'],
  },
  lab: {
    label: 'Lab', title: 'Lab workspace', description: 'Pending test orders and published results.',
    identifier: 'Lab account ID', color: 'staff', art: 'teal',
    orb: ['#d9fff6', '#3fd0b8', '#0f7f8a'],
  },
};

function splashSeen() {
  try {
    return sessionStorage.getItem('rural-care-sign-in') === 'open';
  } catch {
    return true;
  }
}

export default function Login({ initialPortal, signIn, startupError }) {
  const [portal, setPortal] = useState(portals[initialPortal] ? initialPortal : 'patient');
  const [screen, setScreen] = useState(() => splashSeen() ? 'signin' : 'splash');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [help, showHelp] = useState(false);
  const selected = portals[portal];
  const tilt = useTilt(10);

  useEffect(() => {
    document.title = 'Sign in · Rural Care Connect';
  }, []);

  function choose(next) {
    setPortal(next);
    setAccount('');
    setPassword('');
    setShowPassword(false);
    showHelp(false);
    setError('');
  }

  function openForm() {
    try { sessionStorage.setItem('rural-care-sign-in', 'open'); } catch { /* Private browsing may disable storage. */ }
    setScreen('signin');
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await signIn({ account: account.trim(), password, portal });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className={`ob-login2 portal-${selected.color} screen-${screen}`}>
    <Aurora tone={selected.color} />
    <section className="ob-login2-hero" ref={tilt}>
      <div className="ob-login2-brand"><span className="ob-mark"><HeartPulse size={18} strokeWidth={2.4} aria-hidden /></span>Rural Care Connect</div>
      <div className="ob-login2-art">
        <GlassCross size={300} hue={selected.art} />
        <GlassOrb size={70} className="ob-login2-moon" colors={selected.orb} />
      </div>
      <div className="ob-login2-copy">
        <h1>{selected.title}</h1>
        <p>{selected.description}</p>
      </div>
      <button className="ob-cta ob-login2-start" type="button" onClick={openForm}>Get started<span><ArrowRight size={18} aria-hidden /></span></button>
    </section>
    <section className="ob-login2-panel">
      <div className="ob-login2-card">
        <button type="button" className="ob-back ob-login2-backsplash" onClick={() => setScreen('splash')} aria-label="Back"><ArrowLeft size={18} aria-hidden /></button>
        <h2>Sign in</h2>
        <p className="ob-login2-sub">{selected.title}</p>
        <div className="ob-segment" role="group" aria-label="Choose your workspace">
          {Object.entries(portals).map(([key, item]) => <button key={key} type="button" className={portal === key ? 'active' : ''}
            aria-pressed={portal === key} disabled={busy} onClick={() => choose(key)}>{item.label}</button>)}
        </div>
        <form className="ob-login-form" onSubmit={submit}>
          <label className="ob-field" htmlFor="account-id"><span>{selected.identifier}</span>
            <input id="account-id" name="username" autoComplete="username" autoCapitalize="none" spellCheck="false"
              required maxLength={60} value={account} onChange={(event) => setAccount(event.target.value)} />
          </label>
          <div className="ob-field">
            <span className="ob-field-row"><label htmlFor="account-password">Password</label>
              <button className="ob-textlink" type="button" aria-expanded={help} onClick={() => showHelp(!help)}>Forgot password?</button></span>
            <div className="ob-password">
              <input id="account-password" name="password" type={showPassword ? 'text' : 'password'}
                required maxLength={128} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>
          {help && <p className="ob-reset-help">Contact your facility administrator to reset your password.</p>}
          <ErrorMessage>{error || startupError}</ErrorMessage>
          <button className="ob-cta" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<span><ArrowRight size={18} aria-hidden /></span></button>
        </form>
      </div>
    </section>
  </main>;
}
