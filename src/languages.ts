// The languages the speech model writes well enough to offer. Left to find the language by itself, it sometimes takes
// accented English for another language and loses most of the words, so the person can say which one it is.

/** the model's own codes */
export const LANGUAGES = [
  'en', 'ar', 'bg', 'zh-CN', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'he-IL', 'hi', 'hu', 'it', 'ja-JP', 'ko', 'lv', 'lt', 'nb', 'nn', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'es', 'sv', 'th-TH', 'tr', 'uk', 'vi-VN',
] as const;
export type Language = 'auto' | (typeof LANGUAGES)[number];

/** the saved choice; without one, English on an English computer and otherwise whatever the model hears */
export function languageOf(saved: unknown, computer: string): Language {
  if (saved === 'auto' || LANGUAGES.includes(saved as never)) return saved as Language;
  return /^en\b/i.test(computer) ? 'en' : 'auto';
}
