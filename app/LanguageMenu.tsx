"use client";
import { useEffect } from "react";
import {
  languages,
  locale,
  native,
  parseLanguage,
  type Language,
} from "./languages";
import { labels, registry } from "./i18n";
export function Options() {
  return languages.map((l) => (
    <option key={l} value={l} lang={locale[l]}>
      {native[l]}
    </option>
  ));
}
export function LanguageMenu({
  lang,
  change,
}: {
  lang: Language;
  change: (l: Language) => void;
}) {
  useEffect(() => {
    document.documentElement.lang = locale[lang];
    document.title =
      "BriefReady · " + labels(lang)("Project briefs", "Project briefs");
  }, [lang]);
  return (
    <label className="locale-menu">
      {native[lang]} <span aria-hidden>⌄</span>
      <select
        aria-label={registry[lang].lang}
        value={lang}
        onChange={(e) => {
          const l = parseLanguage(e.target.value);
          localStorage.setItem("briefready-ui", l);
          change(l);
        }}
      >
        <Options />
      </select>
    </label>
  );
}
