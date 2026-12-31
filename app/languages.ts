export const languages = [
  "English",
  "Hinglish",
  "Hindi",
  "Bengali",
  "Gujarati",
  "Tamil",
  "Telugu",
  "Japanese",
] as const;
export type Language = (typeof languages)[number];
export const native: Record<Language, string> = {
  English: "English",
  Hinglish: "Hinglish",
  Hindi: "हिन्दी",
  Bengali: "বাংলা · Beta",
  Gujarati: "ગુજરાતી · Beta",
  Tamil: "தமிழ் · Beta",
  Telugu: "తెలుగు · Beta",
  Japanese: "日本語 · Beta",
};
export const locale: Record<Language, string> = {
  English: "en",
  Hinglish: "hi-Latn",
  Hindi: "hi",
  Bengali: "bn",
  Gujarati: "gu",
  Tamil: "ta",
  Telugu: "te",
  Japanese: "ja",
};
export const parseLanguage = (s: unknown): Language =>
  languages.find((l) => l === s) ?? "English";
export const stamp = (date: string | number, l: Language) =>
  new Date(date).toLocaleString(locale[l], {
    dateStyle: "medium",
    timeStyle: "long",
  });
export function digits(s: string) {
  return s
    .normalize("NFKC")
    .replace(/[०-९০-৯૦-૯௦-௯౦-౯]/gu, (d) => String((d.charCodeAt(0) & 15) - 6));
}
