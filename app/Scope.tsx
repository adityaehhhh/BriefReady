import { native, stamp } from "./languages";
import { copyFor, type Scope, type Flow, type Identity } from "./flow";
import { labels } from "./flowLabels";
import type { Language } from "./workspace";
export function Summary({
  scope: s,
  previous,
  id,
  lang,
}: {
  scope: Scope;
  previous?: Scope;
  id: Identity;
  lang: Language;
}) {
  const t = labels(lang),
    c = copyFor(lang);
  const translation = (i: number) =>
    s.translation?.values[i] ? (
      <p>
        <small>
          {t("Machine translation", "Machine translation")} ·{" "}
          {native[s.translation.target]}
        </small>
        {s.translation.values[i]}
      </p>
    ) : null;
  const fields = {
    deliverables: t("Deliverables", "Kya milega"),
    exclusions: t("Exclusions", "Kya shaamil nahi hai"),
    amount: t("Amount and currency", "Amount aur currency"),
    terms: t("Terms", "Shartein"),
  };
  const diff = (old: string | undefined, value: string) => (
    <>
      {old !== undefined && old !== value && <del>{old || c.tbc}</del>}
      <span>{value || c.tbc}</span>
    </>
  );
  const fact = (scope: Scope, i: number) =>
    scope.facts
      .filter((x) => x.category === i)
      .map((x) => x.text + " (" + x.source + ")")
      .join("\n");
  return (
    <div className="summary">
      <p>
        {t("Named approver", "Approver")} · {id.name} · {native[id.language]}
      </p>
      {previous && (
        <p>
          {t(
            "Changes since the last approval are shown with the old text crossed out.",
            "Pichhle version ka badla hua text kaata gaya hai.",
          )}
        </p>
      )}
      <h3>{t("Confirmed details", "Pakka scope")}</h3>
      {!s.facts.length && <p>{c.tbc}</p>}
      {Array.from(
        new Set(
          [...s.facts, ...(previous?.facts || [])].map((f) => f.category),
        ),
      ).map((i) => (
        <div className="fact" key={i}>
          <b>{c.cats[i]}</b>
          {diff(previous && fact(previous, i), fact(s, i))}
          {s.facts.map((x, index) =>
            x.category === i ? (
              <div key={index}>{translation(index)}</div>
            ) : null,
          )}
        </div>
      ))}
      <h3>{t("Proposed by developer", "Developer ka proposal")}</h3>
      {(Object.keys(fields) as (keyof typeof fields)[]).map((k, i) => (
        <div className="fact" key={k}>
          <b>{fields[k]}</b>
          {diff(previous?.[k], s[k])}
          {translation(s.facts.length + i)}
        </div>
      ))}
      {s.translation && (
        <p>
          {t("Confirm brief", "Brief confirm karein")} ·{" "}
          {t("Original wording", "Original text")}
        </p>
      )}
      <h3>{t("Open items", "Baaki faisle")}</h3>
      {diff(
        previous && previous.open.map((i) => c.cats[i]).join(", "),
        s.open.map((i) => c.cats[i]).join(", ") || t("None", "Koi nahi"),
      )}
    </div>
  );
}
export function History({
  f,
  id,
  lang,
}: {
  f: Flow;
  id: Identity;
  lang: Language;
}) {
  const t = labels(lang);
  if (!f.versions.length) return null;
  return (
    <section>
      <h2>{t("Version history", "Purane versions")}</h2>
      {f.versions.map((v, i) => (
        <details key={v.at}>
          <summary>
            {t("Locked version", "Locked version")} {i + 1} · {v.person} ·{" "}
            {stamp(v.at, lang)}
          </summary>
          <Summary
            scope={v.scope}
            previous={f.versions[i - 1]?.scope}
            id={id}
            lang={lang}
          />
          {v.confirmedText && (
            <small>
              {t("Original wording", "Original text")} ·{" "}
              {native[v.interfaceLanguage ?? id.language]}
            </small>
          )}
          {v.ack && (
            <small>
              {t("Open items acknowledged", "Baaki faisle dekhe gaye")}
            </small>
          )}
        </details>
      ))}
    </section>
  );
}
