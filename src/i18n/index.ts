import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locales/en.json';
import ka from '../locales/ka.json';
import ru from '../locales/ru.json';

export const DEFAULT_LANGUAGE = 'en';
export const LANGUAGE_STORAGE_KEY = 'easywork.language';
export const SUPPORTED_LANGUAGES = ['en', 'ka', 'ru'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const resources = {
  en: { translation: en },
  ka: { translation: ka },
  ru: { translation: ru },
};

export const isSupportedLanguage = (language: string): language is SupportedLanguage =>
  SUPPORTED_LANGUAGES.includes(language as SupportedLanguage);

export const initI18n = async () => {
  if (i18n.isInitialized) {
    return i18n;
  }

  const storedLanguage = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
  const language = storedLanguage && isSupportedLanguage(storedLanguage) ? storedLanguage : DEFAULT_LANGUAGE;

  await i18n.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: SUPPORTED_LANGUAGES,
    interpolation: { escapeValue: false },
    returnEmptyString: false,
    parseMissingKeyHandler: () => '',
  });

  return i18n;
};

export const changeLanguage = async (language: SupportedLanguage) => {
  await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  await i18n.changeLanguage(language);
};

export default i18n;
