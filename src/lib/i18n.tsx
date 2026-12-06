import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadUiSettings, saveUiSettings, type UiLanguage } from './uiSettings';

export type { UiLanguage } from './uiSettings';
export type TranslationValues = Record<string, string | number>;

export function translate(language: UiLanguage, zh: string, en: string, values?: TranslationValues): string {
  const template = language === 'en' ? en : zh;
  if (!values) return template;
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

interface I18nValue {
  language: UiLanguage;
  setLanguage: (language: UiLanguage) => void;
  t: (zh: string, en: string, values?: TranslationValues) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<UiLanguage>(() => loadUiSettings().language);

  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    const current = loadUiSettings();
    if (current.language !== language) saveUiSettings({ ...current, language });
  }, [language]);

  const setLanguage = useCallback((next: UiLanguage) => setLanguageState(next), []);
  const t = useCallback(
    (zh: string, en: string, values?: TranslationValues) => translate(language, zh, en, values),
    [language],
  );
  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}
