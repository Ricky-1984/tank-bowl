// Lingua corrente e locale: stato condiviso UI/motore (formattazione
// numeri e date nei testi generati). Dizionario in src/ui/i18n.js.
export const LANGUAGES = [
  { id: 'it', label: 'Italiano', locale: 'it-IT' },
  { id: 'en', label: 'English', locale: 'en-GB' },
  { id: 'es', label: 'Español', locale: 'es-ES' },
];
export const LANGUAGE_STORAGE_KEY = 'tank-bowl-language-v1';
export function normalizeLanguage(language) {
  return LANGUAGES.some((entry) => entry.id === language) ? language : 'it';
}
export function languageLocale(language) {
  return LANGUAGES.find((entry) => entry.id === normalizeLanguage(language)).locale;
}
let currentLanguage = 'it';
export function setCurrentLanguage(language) { currentLanguage = normalizeLanguage(language); return currentLanguage; }
export function getCurrentLanguage() { return currentLanguage; }
export function currentLocale() { return languageLocale(currentLanguage); }
export function loadLanguage(storage = globalThis.localStorage) {
  try {
    const direct = storage?.getItem(LANGUAGE_STORAGE_KEY);
    if (direct) return setCurrentLanguage(direct);
    const mirror = JSON.parse(storage?.getItem('tank-bowl-settings-v2') || 'null');
    return setCurrentLanguage(mirror?.language);
  } catch {
    return 'it';
  }
}
export function saveLanguage(language, storage = globalThis.localStorage) {
  const normalized = setCurrentLanguage(language);
  try { storage?.setItem(LANGUAGE_STORAGE_KEY, normalized); } catch { /* preferenza non salvata */ }
  return normalized;
}
