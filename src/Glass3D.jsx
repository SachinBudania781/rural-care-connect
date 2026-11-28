import { useEffect, useId, useRef } from 'react';

/* Glossy 3D glass objects drawn in SVG: layered extrusion, a tinted face, a specular sheen
   and a light rim. They stay crisp on any screen and cost no 3D library on slow phones. */

const PLUS = 'M38 6h24a10 10 0 0 1 10 10v22h22a10 10 0 0 1 10 10v24a10 10 0 0 1-10 10H72v22a10 10 0 0 1-10 10H38a10 10 0 0 1-10-10V82H6A10 10 0 0 1-4 72V48a10 10 0 0 1 10-10h22V16A10 10 0 0 1 38 6z';
const PIN = 'M50 2C76 2 96 21 96 46c0 30-30 54-46 74C34 100 4 76 4 46 4 21 24 2 50 2zM50 26a19 19 0 1 0 0 38 19 19 0 1 0 0-38z';
const HEART = 'M50 112C18 89 2 68 2 42 2 21 17 6 36 6c7 0 14 4 14 12 0-8 7-12 14-12 19 0 34 15 34 36 0 26-16 47-48 70z';
const FLASK = 'M36 4h28a4 4 0 0 1 0 8h-3v30l31 56c5 9-1 20-11 20H19C9 118 3 107 8 98l31-56V12h-3a4 4 0 0 1 0-8z';

export const palettes = {
  blue: ['#e8f4ff', '#9fd0ff', '#4b8dff', '#2f5bea', '#1b3fb8'],
  emerald: ['#ecfff6', '#a5f0cf', '#2fc48c', '#119067', '#0a5e44'],
  indigo: ['#eef0ff', '#bfc6ff', '#7d78ff', '#5040e0', '#2f2499'],
  ember: ['#fff4ea', '#ffc999', '#ff8a4c', '#e0582a', '#9c3410'],
};

function GlassShape({ path, viewBox, size, hue, className, depth = 9, children, rule = 'nonzero' }) {
  const id = useId().replace(/:/g, '');
  const p = palettes[hue] ?? palettes.blue;
  return <div className={`ob-glass3d ob-glass-shape ${className}`} style={{ width: size, height: size, '--glass-glow': p[3] }} aria-hidden="true">
    <svg viewBox={viewBox} width="100%" height="100%">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={p[0]} stopOpacity=".96" />
          <stop offset=".35" stopColor={p[1]} stopOpacity=".86" />
          <stop offset=".75" stopColor={p[2]} stopOpacity=".8" />
          <stop offset="1" stopColor={p[3]} stopOpacity=".92" />
        </linearGradient>
        <linearGradient id={`${id}d`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={p[2]} />
          <stop offset="1" stopColor={p[4]} />
        </linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".95" />
          <stop offset=".45" stopColor="#fff" stopOpacity=".1" />
          <stop offset="1" stopColor="#fff" stopOpacity=".55" />
        </linearGradient>
        <radialGradient id={`${id}s`} cx=".3" cy=".22" r=".5">
          <stop offset="0" stopColor="#fff" stopOpacity=".92" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}b`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7" /></filter>
        <clipPath id={`${id}c`}><path d={path} clipRule={rule} /></clipPath>
      </defs>
      <ellipse cx="50" cy="132" rx="46" ry="7" fill={p[3]} opacity=".22" filter={`url(#${id}b)`} />
      {Array.from({ length: depth }, (_, i) => <path key={i} d={path} fillRule={rule}
        transform={`translate(${(depth - i) * 1.1} ${(depth - i) * 1.4})`} fill={`url(#${id}d)`} opacity={0.55 + i * 0.04} />)}
      <path d={path} fillRule={rule} fill={`url(#${id}f)`} />
      <g clipPath={`url(#${id}c)`}>
        {children?.({ id, p })}
        <ellipse cx="30" cy="22" rx="46" ry="30" fill={`url(#${id}s)`} />
        <path d="M-10 70 Q 40 40 110 62 L110 130 L-10 130Z" fill={p[4]} opacity=".1" />
        <rect x="34" y="4" width="7" height="120" rx="3.5" fill="#fff" opacity=".32" transform="rotate(-24 52 64)" />
      </g>
      <path d={path} fillRule={rule} fill="none" stroke={`url(#${id}r)`} strokeWidth="1.6" />
    </svg>
  </div>;
}

export function GlassCross({ size = 220, hue = 'blue', className = '' }) {
  return <GlassShape path={PLUS} viewBox="-24 -14 148 152" size={size} hue={hue} className={`ob-glass-cross ${className}`} />;
}

export function GlassPin({ size = 220, className = '' }) {
  return <GlassShape path={PIN} viewBox="-22 -12 148 152" size={size} hue="emerald" rule="evenodd" className={`ob-glass-cross ${className}`} />;
}

export function GlassHeart({ size = 220, className = '' }) {
  return <GlassShape path={HEART} viewBox="-22 -14 148 152" size={size} hue="indigo" className={`ob-glass-cross ${className}`}>
    {() => <polyline className="ob-pulse-line" points="-4,58 26,58 34,44 44,78 54,30 62,62 70,52 104,52" fill="none" stroke="#fff"
      strokeOpacity=".9" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />}
  </GlassShape>;
}

export function GlassFlask({ size = 220, className = '' }) {
  return <GlassShape path={FLASK} viewBox="-22 -14 148 152" size={size} hue="ember" className={`ob-glass-cross ${className}`}>
    {({ p }) => <>
      <path className="ob-flask-liquid" d="M-10 74 Q 25 64 50 74 T 110 72 V130 H-10Z" fill={p[3]} opacity=".55" />
      <circle className="ob-bubble" cx="40" cy="98" r="4" fill="#fff" opacity=".7" />
      <circle className="ob-bubble b2" cx="60" cy="104" r="3" fill="#fff" opacity=".6" />
      <circle className="ob-bubble b3" cx="52" cy="92" r="2.2" fill="#fff" opacity=".7" />
    </>}
  </GlassShape>;
}

export function GlassOrb({ size = 180, colors = ['#7ee8fa', '#5b8cff', '#a66bff'], className = '', children, pulse = false }) {
  const id = useId().replace(/:/g, '');
  return <div className={`ob-glass3d ob-glass-orb ${pulse ? 'pulse' : ''} ${className}`} style={{ width: size, height: size, '--orb-glow': colors[1] }}>
    <svg viewBox="0 0 200 200" width="100%" height="100%" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}a`} cx=".35" cy=".3" r=".75">
          <stop offset="0" stopColor="#fff" stopOpacity=".95" />
          <stop offset=".18" stopColor={colors[0]} />
          <stop offset=".62" stopColor={colors[1]} />
          <stop offset="1" stopColor={colors[2]} />
        </radialGradient>
        <radialGradient id={`${id}h`} cx=".32" cy=".2" r=".32">
          <stop offset="0" stopColor="#fff" stopOpacity=".95" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}r`} cx=".7" cy=".82" r=".4">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}b`}><feGaussianBlur stdDeviation="9" /></filter>
      </defs>
      <ellipse cx="100" cy="188" rx="58" ry="8" fill={colors[2]} opacity=".25" filter={`url(#${id}b)`} />
      <circle cx="100" cy="96" r="84" fill={`url(#${id}a)`} />
      <ellipse className="ob-orb-swirl" cx="100" cy="110" rx="70" ry="26" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="10" transform="rotate(-18 100 110)" />
      <circle cx="100" cy="96" r="84" fill={`url(#${id}r)`} />
      <ellipse cx="72" cy="54" rx="38" ry="24" fill={`url(#${id}h)`} transform="rotate(-24 72 54)" />
      <circle cx="100" cy="96" r="83" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.5" />
    </svg>
    {children && <div className="ob-orb-content">{children}</div>}
  </div>;
}

/* Soft drifting colour field behind heroes and workspaces; colours come from the portal theme. */
export function Aurora() {
  return <div className="ob-aurora" aria-hidden="true"><i /><i /><i /></div>;
}

/* Pointer-driven 3D tilt. Off for touch screens and reduced-motion settings. */
export function useTilt(strength = 8) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.matchMedia('(hover: none)').matches) return undefined;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty('--rx', `${(-y * strength).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${(x * strength).toFixed(2)}deg`);
      el.style.setProperty('--gx', `${((x + 0.5) * 100).toFixed(1)}%`);
      el.style.setProperty('--gy', `${((y + 0.5) * 100).toFixed(1)}%`);
    };
    const leave = () => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, [strength]);
  return ref;
}
