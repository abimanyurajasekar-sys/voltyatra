import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import te from './te.json';
import hi from './hi.json';

const savedLang = (() => {
  try {
    const l = localStorage.getItem('voltyatra_lang');
    return ['en', 'te', 'hi'].includes(l) ? l : 'en';
  } catch {
    return 'en';
  }
})();

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    te: { translation: te },
    hi: { translation: hi },
  },
  lng: savedLang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

document.documentElement.lang = savedLang;

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng;
  try {
    localStorage.setItem('voltyatra_lang', lng);
  } catch {
    // ignore storage errors
  }
});

export default i18n;
