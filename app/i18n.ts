import { en } from "./en";
import { hg } from "./hg";
import { english, hinglish } from "./accountText";
import { languages, type Language } from "./languages";
import hi from "./locales/hi.json";
import bn from "./locales/bn.json";
import gu from "./locales/gu.json";
import ta from "./locales/ta.json";
import te from "./locales/te.json";
import ja from "./locales/ja.json";
export const packs = {
  Hindi: hi,
  Bengali: bn,
  Gujarati: gu,
  Tamil: ta,
  Telugu: te,
  Japanese: ja,
} satisfies Record<Exclude<Language, "English" | "Hinglish">, typeof hi>;
export const labels = (l: Language) => (key: string, hgText: string) => {
  if (l === "English") return key;
  if (l === "Hinglish") return hgText;
  const value = packs[l][key as keyof typeof hi];
  if (!value) throw Error("Missing localization: " + l + " / " + key);
  return value;
};
function translate<T extends Record<string, string | string[]>>(
  source: T,
  h: T,
  l: Language,
): T {
  if (l === "English") return source;
  if (l === "Hinglish") return h;
  const tr = (key: string) => labels(l)(key, key);
  return Object.fromEntries(
    Object.entries(source).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.map(tr) : tr(value),
    ]),
  ) as T;
}
const all = <T>(fn: (l: Language) => T) =>
  Object.fromEntries(languages.map((l) => [l, fn(l)])) as Record<Language, T>;
export const registry = all((l) => translate(en, hg, l));
export const accounts = all((l) => translate(english, hinglish, l));
export const copyFor = (l: Language) => registry[l];
