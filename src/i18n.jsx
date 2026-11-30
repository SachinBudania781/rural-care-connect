import { createContext, useContext, useEffect, useState } from 'react';
import { Languages } from 'lucide-react';
import dictionaries from './translations.js';

export const languages = [['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी'], ['bn', 'বাংলা'], ['ta', 'தமிழ்']];
const locales = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN', bn: 'bn-IN', ta: 'ta-IN' };
const storageKey = 'carebrief-language';

let current = 'en';
export const currentLanguage = () => current;
export const currentLocale = () => locales[current] ?? 'en-IN';

/* Interface text is keyed by its English wording; anything without a translation falls back to English. */
export function translate(key, vars) {
  let text = dictionaries[current]?.[key] ?? key;
  if (vars) text = text.replace(/\{(\w+)\}/g, (match, name) => (vars[name] ?? match));
  return text;
}

function initialLanguage() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (Object.hasOwn(locales, saved)) return saved;
  } catch { /* Storage can be unavailable. */ }
  return 'en';
}

const LanguageContext = createContext({ lang: 'en', setLang: () => {} });

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    current = initialLanguage();
    return current;
  });
  useEffect(() => { document.documentElement.lang = locales[lang].slice(0, 2); }, [lang]);
  function setLang(next) {
    if (!Object.hasOwn(locales, next)) return;
    current = next;
    try { localStorage.setItem(storageKey, next); } catch { /* Storage can be unavailable. */ }
    setLangState(next);
  }
  return <LanguageContext.Provider value={{ lang, setLang }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

/* Components call useT() so they re-render when the language changes. */
export function useT() {
  useContext(LanguageContext);
  return translate;
}

export function LanguagePicker({ className = '' }) {
  const { lang, setLang } = useLanguage();
  return <label className={`language-picker ${className}`}>
    <Languages size={16} aria-hidden />
    <span className="sr-only">{translate('Language')}</span>
    <select value={lang} onChange={(event) => setLang(event.target.value)} aria-label={translate('Language')}>
      {languages.map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
    </select>
  </label>;
}
