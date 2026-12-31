import { useState } from "react";
import { detect } from "./linguistics";
import { native, type Language } from "./languages";
import { labels, registry } from "./i18n";
import { Options } from "./LanguageMenu";
export function SentenceTools({
  line,
  text,
  lang,
  override,
  change,
  provider,
}: {
  line: number;
  text: string;
  lang: Language;
  override?: Language;
  change: (l?: Language) => void;
  provider: string;
}) {
  const t = labels(lang),
    c = registry[lang],
    source = override || detect(text);
  const [result, R] = useState<{
      value: string;
      lang: Language;
      source: Language;
    }>(),
    [busy, B] = useState(false),
    [error, E] = useState(false);
  async function run() {
    if (!confirm(c.ai + " " + provider + "? " + c.warn)) return;
    B(true);
    E(false);
    try {
      const r = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, source, target: lang, consent: true }),
      });
      if (!r.ok) throw Error();
      R({ value: (await r.json()).value, lang, source });
    } catch {
      E(true);
    } finally {
      B(false);
    }
  }
  return (
    <>
      <div className="sentence-tools">
        <select
          aria-label={t("Sentence language", "Sentence ki bhasha") + " " + line}
          value={override || ""}
          onChange={(e) =>
            change((e.target.value || undefined) as Language | undefined)
          }
        >
          <option value="">
            {t("Automatic", "Auto")} · {native[detect(text)]}
          </option>
          <Options />
        </select>
        {provider && lang !== source && (
          <button disabled={busy} onClick={run}>
            {busy ? c.busy : t("Translate", "Translate karein")}
          </button>
        )}
      </div>
      {error && (
        <small className="translation">
          {t("Translation unavailable", "Translation nahi mila")}
        </small>
      )}
      {result && result.lang === lang && result.source === source && (
        <p className="translation">
          <small>{t("Machine translation", "Machine translation")}</small>
          <br />
          {result.value}
        </p>
      )}
    </>
  );
}
