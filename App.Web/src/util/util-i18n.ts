import type { Language } from '../../../App.Server/dto/shared/api-request-dto.ts';

export type { Language };

/** German translations keyed by the English text; a text without an entry stays English. Error messages are not translated. */
const textTranslationDe: Record<string, string> = {
  Home: 'Start',
  Storage: 'Speicher',
  Schema: 'Schema',
  Project: 'Projekt',
  Debug: 'Debug',
  About: 'Über',
  'Sign In': 'Anmelden',
  'Sign Out': 'Abmelden',
  'Toggle navigation': 'Navigation umschalten',
  'Demo app.': 'Demo-App.',
  'Welcome to demo app.': 'Willkommen in der Demo-App.',
};

/** Translates the English `text` into `language` (from languageFromPathname); falls back to `text`. */
export function translate(text: string, language: Language): string {
  return language === 'de' ? (textTranslationDe[text] ?? text) : text;
}

export function languageFromPathname(pathname: string): Language {
  return pathname === '/de' || pathname.startsWith('/de/') ? 'de' : 'en';
}

export function stripLanguagePrefix(pathname: string): string {
  if (pathname === '/de') return '/';
  if (pathname.startsWith('/de/')) return pathname.slice(3);
  return pathname;
}

export function withLanguagePrefix(pathname: string, language: Language): string {
  const bare = stripLanguagePrefix(pathname);
  if (language === 'en') return bare;
  return bare === '/' ? '/de' : `/de${bare}`;
}
