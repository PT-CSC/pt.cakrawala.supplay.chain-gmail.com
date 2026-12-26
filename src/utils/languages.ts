export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  dir?: 'ltr' | 'rtl';
}

export const LANGUAGE_STORAGE_KEY = 'csc_app_language_v1';

/**
 * Comprehensive list of world languages (135+ languages) with native names,
 * Indonesian display names, ISO codes, and writing direction (LTR/RTL).
 */
export const WORLD_LANGUAGES: readonly LanguageOption[] = [
  { code: 'id', name: 'Bahasa Indonesia (Asli)', nativeName: 'Bahasa Indonesia' },
  { code: 'en', name: 'Inggris', nativeName: 'English' },
  { code: 'jv', name: 'Jawa', nativeName: 'Basa Jawa' },
  { code: 'su', name: 'Sunda', nativeName: 'Basa Sunda' },
  { code: 'ms', name: 'Melayu', nativeName: 'Bahasa Melayu' },
  { code: 'zh-CN', name: 'Mandarin (Sederhana)', nativeName: '中文 (简体)' },
  { code: 'zh-TW', name: 'Mandarin (Tradisional)', nativeName: '中文 (繁體)' },
  { code: 'yue', name: 'Kanton', nativeName: '粵語' },
  { code: 'ja', name: 'Jepang', nativeName: '日本語' },
  { code: 'ko', name: 'Korea', nativeName: '한국어' },
  { code: 'ar', name: 'Arab', nativeName: 'العربية', dir: 'rtl' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'af', name: 'Afrikaans', nativeName: 'Afrikaans' },
  { code: 'sq', name: 'Albania', nativeName: 'Shqip' },
  { code: 'am', name: 'Amharik', nativeName: 'አማርኛ' },
  { code: 'hy', name: 'Armenia', nativeName: 'Հայերեն' },
  { code: 'as', name: 'Assam', nativeName: 'অসমীয়া' },
  { code: 'ay', name: 'Aymara', nativeName: 'Aymar aru' },
  { code: 'az', name: 'Azerbaijan', nativeName: 'Azərbaycan' },
  { code: 'bm', name: 'Bambara', nativeName: 'Bamanankan' },
  { code: 'eu', name: 'Basque', nativeName: 'Euskara' },
  { code: 'be', name: 'Belarusia', nativeName: 'Беларуская' },
  { code: 'nl', name: 'Belanda', nativeName: 'Nederlands' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'bho', name: 'Bhojpuri', nativeName: 'भोजपुरी' },
  { code: 'bs', name: 'Bosnia', nativeName: 'Bosanski' },
  { code: 'bg', name: 'Bulgaria', nativeName: 'Български' },
  { code: 'my', name: 'Burma (Myanmar)', nativeName: 'မြန်မာစာ' },
  { code: 'ceb', name: 'Cebuano', nativeName: 'Binisaya' },
  { code: 'ny', name: 'Chichewa', nativeName: 'Chichewa' },
  { code: 'cs', name: 'Ceko', nativeName: 'Čeština' },
  { code: 'da', name: 'Denmark', nativeName: 'Dansk' },
  { code: 'dv', name: 'Divehi', nativeName: 'ދިވެހި', dir: 'rtl' },
  { code: 'doi', name: 'Dogri', nativeName: 'डोगरी' },
  { code: 'eo', name: 'Esperanto', nativeName: 'Esperanto' },
  { code: 'et', name: 'Estonia', nativeName: 'Eesti' },
  { code: 'ee', name: 'Ewe', nativeName: 'Eʋegbe' },
  { code: 'tl', name: 'Filipino (Tagalog)', nativeName: 'Tagalog' },
  { code: 'fi', name: 'Finlandia', nativeName: 'Suomi' },
  { code: 'fy', name: 'Frisia', nativeName: 'Frysk' },
  { code: 'gl', name: 'Galisia', nativeName: 'Galego' },
  { code: 'ka', name: 'Georgia', nativeName: 'ქართული' },
  { code: 'el', name: 'Yunani', nativeName: 'Ελληνικά' },
  { code: 'gn', name: 'Guarani', nativeName: 'Avañeʼẽ' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'ht', name: 'Kreol Haiti', nativeName: 'Kreyòl ayisyen' },
  { code: 'ha', name: 'Hausa', nativeName: 'Hausa' },
  { code: 'haw', name: 'Hawaii', nativeName: 'ʻŌlelo Hawaiʻi' },
  { code: 'iw', name: 'Ibrani (Hebrew)', nativeName: 'עברית', dir: 'rtl' },
  { code: 'hmn', name: 'Hmong', nativeName: 'Hmoob' },
  { code: 'hu', name: 'Hungaria', nativeName: 'Magyar' },
  { code: 'is', name: 'Islandia', nativeName: 'Íslenska' },
  { code: 'ig', name: 'Igbo', nativeName: 'Igbo' },
  { code: 'ilo', name: 'Iloko', nativeName: 'Ilokano' },
  { code: 'ga', name: 'Irlandia', nativeName: 'Gaeilge' },
  { code: 'it', name: 'Italia', nativeName: 'Italiano' },
  { code: 'de', name: 'Jerman', nativeName: 'Deutsch' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'ca', name: 'Katalan', nativeName: 'Català' },
  { code: 'kk', name: 'Kazakh', nativeName: 'Қазақ тілі' },
  { code: 'km', name: 'Khmer (Kamboja)', nativeName: 'ភាសាខ្មែរ' },
  { code: 'rw', name: 'Kinyarwanda', nativeName: 'Ikinyarwanda' },
  { code: 'gom', name: 'Konkani', nativeName: 'कोंकणी' },
  { code: 'co', name: 'Korsika', nativeName: 'Corsu' },
  { code: 'kri', name: 'Krio', nativeName: 'Krio' },
  { code: 'hr', name: 'Kroasia', nativeName: 'Hrvatski' },
  { code: 'ku', name: 'Kurdi (Kurmanji)', nativeName: 'Kurdî' },
  { code: 'ckb', name: 'Kurdi (Sorani)', nativeName: 'سۆرانی', dir: 'rtl' },
  { code: 'ky', name: 'Kirgiz', nativeName: 'Кыргызча' },
  { code: 'lo', name: 'Lao', nativeName: 'ລາວ' },
  { code: 'la', name: 'Latin', nativeName: 'Latina' },
  { code: 'lv', name: 'Latvia', nativeName: 'Latviešu' },
  { code: 'ln', name: 'Lingala', nativeName: 'Lingála' },
  { code: 'lt', name: 'Lituania', nativeName: 'Lietuvių' },
  { code: 'lg', name: 'Luganda', nativeName: 'Luganda' },
  { code: 'lb', name: 'Luksemburg', nativeName: 'Lëtzebuergesch' },
  { code: 'mk', name: 'Makedonia', nativeName: 'Македонски' },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली' },
  { code: 'mg', name: 'Malagasi', nativeName: 'Malagasy' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'mt', name: 'Malta', nativeName: 'Malti' },
  { code: 'mi', name: 'Maori', nativeName: 'Te Reo Māori' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'mni-Mtei', name: 'Meiteilon (Manipuri)', nativeName: 'মৈতৈলোন্' },
  { code: 'lus', name: 'Mizo', nativeName: 'Mizo ṭawng' },
  { code: 'mn', name: 'Mongolia', nativeName: 'Монгол' },
  { code: 'ne', name: 'Nepal', nativeName: 'नेपाली' },
  { code: 'no', name: 'Norwegia', nativeName: 'Norsk' },
  { code: 'or', name: 'Odia (Oriya)', nativeName: 'ଓଡ଼ିଆ' },
  { code: 'om', name: 'Oromo', nativeName: 'Afaan Oromoo' },
  { code: 'ps', name: 'Pashto', nativeName: 'پښتو', dir: 'rtl' },
  { code: 'fa', name: 'Persia (Farsi)', nativeName: 'فارسی', dir: 'rtl' },
  { code: 'pl', name: 'Polandia', nativeName: 'Polski' },
  { code: 'pt', name: 'Portugis', nativeName: 'Português' },
  { code: 'pt-BR', name: 'Portugis (Brasil)', nativeName: 'Português (Brasil)' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ' },
  { code: 'fr', name: 'Prancis', nativeName: 'Français' },
  { code: 'qu', name: 'Quechua', nativeName: 'Runasimi' },
  { code: 'ro', name: 'Rumania', nativeName: 'Română' },
  { code: 'ru', name: 'Rusia', nativeName: 'Русский' },
  { code: 'sm', name: 'Samoa', nativeName: 'Gagana Sāmoa' },
  { code: 'sa', name: 'Sanskerta', nativeName: 'संस्कृतम्' },
  { code: 'gd', name: 'Gaelik Skotlandia', nativeName: 'Gàidhlig' },
  { code: 'nso', name: 'Sepedi', nativeName: 'Sepedi' },
  { code: 'sr', name: 'Serbia', nativeName: 'Српски' },
  { code: 'st', name: 'Sesotho', nativeName: 'Sesotho' },
  { code: 'sn', name: 'Shona', nativeName: 'ChiShona' },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي', dir: 'rtl' },
  { code: 'si', name: 'Sinhala', nativeName: 'සිංහල' },
  { code: 'sk', name: 'Slowakia', nativeName: 'Slovenčina' },
  { code: 'sl', name: 'Slovenia', nativeName: 'Slovenščina' },
  { code: 'so', name: 'Somalia', nativeName: 'Soomaali' },
  { code: 'es', name: 'Spanyol', nativeName: 'Español' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili' },
  { code: 'sv', name: 'Swedia', nativeName: 'Svenska' },
  { code: 'tg', name: 'Tajik', nativeName: 'Тоҷикӣ' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'tt', name: 'Tatar', nativeName: 'Татарча' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'th', name: 'Thailand', nativeName: 'ไทย' },
  { code: 'ti', name: 'Tigrinya', nativeName: 'ትግርኛ' },
  { code: 'ts', name: 'Tsonga', nativeName: 'Xitsonga' },
  { code: 'tr', name: 'Turki', nativeName: 'Türkçe' },
  { code: 'tk', name: 'Turkmen', nativeName: 'Türkmençe' },
  { code: 'ak', name: 'Twi (Akan)', nativeName: 'Twi' },
  { code: 'uk', name: 'Ukraina', nativeName: 'Українська' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', dir: 'rtl' },
  { code: 'ug', name: 'Uyghur', nativeName: 'ئۇيغۇرچە', dir: 'rtl' },
  { code: 'uz', name: 'Uzbek', nativeName: 'Oʻzbekcha' },
  { code: 'vi', name: 'Vietnam', nativeName: 'Tiếng Việt' },
  { code: 'cy', name: 'Wales (Welsh)', nativeName: 'Cymraeg' },
  { code: 'xh', name: 'Xhosa', nativeName: 'isiXhosa' },
  { code: 'yi', name: 'Yiddish', nativeName: 'ייִדיש', dir: 'rtl' },
  { code: 'yo', name: 'Yoruba', nativeName: 'Yorùbá' },
  { code: 'zu', name: 'Zulu', nativeName: 'isiZulu' },
  { code: 'ace', name: 'Aceh', nativeName: 'Bahsa Acèh' },
  { code: 'ban', name: 'Bali', nativeName: 'Basa Bali' },
  { code: 'btx', name: 'Batak Karo', nativeName: 'Cakap Karo' },
  { code: 'bbc', name: 'Batak Toba', nativeName: 'Hata Batak Toba' },
  { code: 'bew', name: 'Betawi', nativeName: 'Betawi' },
  { code: 'min', name: 'Minangkabau', nativeName: 'Baso Minangkabau' },
  { code: 'tet', name: 'Tetun', nativeName: 'Tetun' },
  { code: 'bo', name: 'Tibet', nativeName: 'བོད་སྐད' },
  { code: 'to', name: 'Tonga', nativeName: 'Lea faka-Tonga' },
  { code: 'fj', name: 'Fiji', nativeName: 'Vosa Vakaviti' },
  { code: 'ty', name: 'Tahiti', nativeName: 'Reo Tahiti' },
] as const;

export function getLanguageOption(code: string): LanguageOption {
  return (
    WORLD_LANGUAGES.find((l) => l.code === code) ||
    WORLD_LANGUAGES[0]
  );
}

export function getSavedLanguage(): string {
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved && WORLD_LANGUAGES.some((l) => l.code === saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read failures
  }
  return 'id';
}

export function saveLanguage(code: string): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  } catch {
    // Ignore storage write failures
  }
}
