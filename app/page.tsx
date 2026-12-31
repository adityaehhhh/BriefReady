"use client";
import { Ask } from "./chat/Ask";
import { initial } from "./flow";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  ClipboardPaste,
  Copy,
  CheckCircle2,
  HelpCircle,
  CircleMinus,
  LockKeyhole,
  Moon,
  Sun,
  FileText,
  ArrowUpRight,
} from "lucide-react";
import { analyze, vague, type Suggestion } from "./core";
import { projectReview } from "./projectReview";
import { SentenceTools } from "./SentenceTools";
import { native, locale, parseLanguage, stamp } from "./languages";
import { registry, accounts, labels } from "./i18n";
import { LanguageMenu } from "./LanguageMenu";
import { Dashboard, api } from "./Dashboard";

import type { Session, Project } from "./workspace";

type Review = ReturnType<typeof analyze> & {
  proposed?: Suggestion[];
  failed?: boolean;
};
const states = ["confirmed", "unclear", "missing"] as const;
const icons = [CheckCircle2, HelpCircle, CircleMinus];
function Mark({ text }: { text: string }) {
  return text
    .split(new RegExp("(" + vague.source + ")", vague.flags))
    .map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s));
}
function Sketch({ index }: { index: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 88 72"
      width="82"
      fill="none"
      stroke="#2747d9"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {index === 0 ? (
        <g transform="rotate(-7 44 36)">
          <path fill="#dce6ff" d="M20 12h48v40H40L27 62V52h-7z" />
          <path fill="white" d="M12 6h49v39H30L19 54v-9h-7z" />
          <path d="M21 17h31M21 25h26M21 33h17M69 14l6-6m-4 14h9" />
          <path fill="#ffebaa" d="M45 34l26 13-11 3-4 11z" />
        </g>
      ) : index === 1 ? (
        <g transform="rotate(6 44 36)">
          <rect x="20" y="6" width="41" height="55" rx="3" fill="white" />
          <path d="M28 16h25M28 24h16M28 33h21M28 42h18M28 51h13" />
          <circle cx="51" cy="34" r="16" fill="#e1ecff" />
          <path strokeWidth="6" d="M63 46l13 13" />
          <path stroke="#ffda68" strokeWidth="8" d="M41 34h20" />
          <path d="M41 34h19" />
        </g>
      ) : (
        <g transform="rotate(-5 44 36)">
          <rect fill="#dee8ff" x="16" y="12" width="40" height="52" rx="3" />
          <rect fill="white" x="23" y="5" width="41" height="53" rx="3" />
          <path d="M31 16h17M31 25h25M31 33h23M31 41h13" />
          <circle cx="60" cy="49" r="14" fill="#cdefd9" />
          <path d="M53 49l5 5 9-11M70 15l5-6m-4 13h8" />
        </g>
      )}
    </svg>
  );
}
export default function Page() {
  const [lang, L] = useState<keyof typeof registry>("English"),
    t = registry[lang];
  const [overrides, override] = useState<Record<number, keyof typeof registry>>(
    {},
  );
  const [dark, D] = useState(false),
    [raw, R] = useState(""),
    [review, V] = useState<Review>(),
    [busy, B] = useState(false);
  const [tab, T] = useState(0),
    [line, H] = useState(0),
    [source, S] = useState(false),
    [filter, F] = useState("");
  const [provider, P] = useState(""),
    [consent, C] = useState(false),
    [accepted, A] = useState<Suggestion[]>([]);
  const [edits, E] = useState<Record<string, string>>({}),
    [notice, N] = useState("");
  const [session, setSession] = useState<Session>(),
    [dashboard, show] = useState(false),
    [project, select] = useState<Project>(),
    [message, msg] = useState(""),
    [failed, fail] = useState("");
  const a = accounts[lang],
    tr = labels(lang);
  function loadProject(p?: Project) {
    override({});
    select(p);
    R(p?.request || "");
    E(p?.accepted_replies?.length ? {} : p?.edits || {});
    V(p ? projectReview(p) : undefined);
    show(false);
    N("");
    msg("");
    T(0);
    F("");
    S(false);
    H(0);
    A([]);
    C(false);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    L(parseLanguage(localStorage.getItem("briefready-ui")));
    const status = new URLSearchParams(location.search).get("account");
    if (status) {
      show(true);
      fail(status === "open" ? "" : status);
      history.replaceState(null, "", "/");
    }
    api({ action: "session" })
      .then(async (result) => {
        const chosen = parseLanguage(
          localStorage.getItem("briefready-signin-language") ||
            localStorage.getItem("briefready-ui"),
        );
        if (result.user && !result.language && status === "open")
          result = await api({ action: "language", language: chosen });
        if (result.user) localStorage.removeItem("briefready-signin-language");
        if (result.language) L(result.language);
        else if (status) L(chosen);
        setSession(result);
        if (result.factor) show(true);
      })
      .catch(() => setSession({ disabled: true }));
  }, []);
  async function save() {
    if (!project) return;
    B(true);
    try {
      const result = await api({
        action: "save",
        id: project.id,
        revision: project.revision,
        edits,
      });
      setSession(result);
      select(result.projects?.find((p) => p.id === project.id));
      msg(a.saved);
    } catch (e) {
      if (e instanceof Error && e.message === "409") {
        msg(a.stale);
        try {
          setSession(await api({ action: "session" }));
          show(true);
        } catch {
          msg(a.error);
        }
      } else msg(a.error);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    fetch("/api/review")
      .then((r) => r.json())
      .then((d) => P(d.provider || ""))
      .catch(() => {});
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale[lang];
  }, [lang]);
  async function run() {
    override({});
    B(true);
    T(0);
    H(0);
    F("");
    S(false);
    E({});
    N("");
    A([]);
    try {
      const r = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request: raw, consent }),
      });
      if (!r.ok) throw Error();
      V(await r.json());
    } catch {
      V({ ...analyze(raw), failed: consent });
    }
    B(false);
    window.scrollTo(0, 0);
  }
  const items = review?.items || [];
  const open = [12, 0, 2, 3, 6, 14, 13, 7, 4, 8, 9, 10, 11, 1, 5]
    .filter((c) =>
      items.some((i) => i.category === c && i.status !== "confirmed"),
    )
    .slice(0, 5);
  const done =
    items.find((i) => i.category === 11 && i.status === "confirmed")?.quote ||
    t.tbc;
  const output =
    tab === 3
      ? open.length
        ? t.hello +
          "\n\n" +
          open
            .map((c, i) => {
              const q = items.find(
                (x) => x.category === c && x.status === "unclear",
              );
              return (
                i +
                1 +
                ". " +
                (q ? "“" + q.quote + "” — " : "") +
                t.questions[c]
              );
            })
            .join("\n\n")
        : t.none
      : items
          .map(
            (i) =>
              (tab === 2 ? "☐ " : "") +
              t.cats[i.category] +
              ": " +
              (i.status === "confirmed" ? i.quote : t.tbc) +
              (tab === 2 ? "\n    " + t.done + ": " + done : ""),
          )
          .join("\n\n");
  const key = lang + tab,
    value = edits[key] ?? output;
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        (value !== output && tab !== 3 ? t.added + "\n\n" : "") + value,
      );
      N(t.copied);
    } catch {
      N(t.error);
    }
  }
  return (
    <div className={dark ? "dark" : ""}>
      <header>
        <nav className="flex items-center justify-between">
          <strong className="flex items-center gap-2">
            <span className="logo">
              <FileText size={24} />
            </span>
            BriefReady
          </strong>
          <div className="flex items-center gap-3">
            {session && !session.disabled && !dashboard && !project && (
              <button
                className="accountLink"
                disabled={busy}
                onClick={() => show(true)}
              >
                {session.user ? a.dashboard : a.login}
              </button>
            )}
            <LanguageMenu
              lang={lang}
              change={(l) => {
                L(l);
                N("");
              }}
            />
            <button
              aria-label={t.theme}
              className="theme"
              onClick={() => D(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          </div>
        </nav>
      </header>
      {dashboard && session ? (
        <Dashboard
          lang={lang}
          language={L}
          session={session}
          failed={failed}
          stale={message === a.stale}
          set={(s) => {
            setSession(s);
            if (!s.user) {
              loadProject();
              show(true);
            } else if (
              project &&
              !s.projects?.some((p) => p.id === project.id)
            ) {
              loadProject();
              show(true);
            }
          }}
          initial={project?.id}
          start={loadProject}
          back={() => show(false)}
        />
      ) : !review ? (
        <main className="landing">
          <h1>
            {t.title}{" "}
            <em>
              {t.accent}
              <svg viewBox="0 0 260 15" preserveAspectRatio="none">
                <path d="M2 12Q114 -3 257 9Q160 4 35 14" fill="currentColor" />
              </svg>
            </em>
          </h1>
          <p>{t.sub}</p>
          <section className="editor">
            <div className="flex justify-between items-center gap-2">
              <b className="flex items-center gap-2">
                <ClipboardPaste size={19} />
                {t.label}
              </b>
              <button disabled={busy} onClick={() => R(raw ? "" : t.example)}>
                {raw ? t.clear : t.sample}
                <ArrowUpRight size={16} />
              </button>
            </div>
            <textarea
              aria-label={t.label}
              maxLength={8000}
              disabled={busy}
              value={raw}
              placeholder={t.placeholder}
              onChange={(e) => R(e.target.value)}
            />
            {provider && (
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={consent}
                  onChange={(e) => C(e.target.checked)}
                />{" "}
                {t.ai} {provider}. {t.warn}
              </label>
            )}
            <footer className="flex justify-between items-center gap-2 flex-wrap">
              <small>{raw.length.toLocaleString(locale[lang])} / 8,000</small>
              <button
                className="primary"
                disabled={busy}
                onClick={() => (raw.trim() ? run() : N(t.empty))}
              >
                {busy ? t.busy : t.run}
                <ArrowRight size={19} />
              </button>
            </footer>
          </section>
          <small
            role="status"
            className="flex justify-center gap-2 items-center mt-4"
          >
            <LockKeyhole size={14} />
            {!raw.trim() && notice ? notice : t.privacy}
          </small>
          <a
            className="inline-block mt-4 font-semibold"
            style={{ color: "var(--blue)" }}
            href="/demo/live"
          >
            {tr("Try the live two-sided demo", "Live demo dekhein") + " →"}
          </a>
          <h2>{t.preview}</h2>
          <div className="steps flex justify-around">
            {t.step.map((s, i) => (
              <div key={s}>
                <Sketch index={i} />
                {s}
              </div>
            ))}
          </div>
        </main>
      ) : (
        <main className="workspace">
          {project && (
            <section className="line mb-4">
              <b>{project.title}</b>
              <small>
                {project.stage && project.stage !== "Draft"
                  ? tr(
                      "Read-only during client review. Accepted replies update this brief.",
                      "Client review ke dauraan sirf padh sakte hain.",
                    )
                  : a.note}
              </small>
              {!!project.accepted_replies?.length &&
                Object.keys(project.edits).length > 0 && (
                  <details>
                    <summary>{t.added}</summary>
                    {Object.entries(project.edits).map(([key, v]) => (
                      <pre className="whitespace-pre-wrap" key={key}>
                        {v}
                      </pre>
                    ))}
                  </details>
                )}
              {project.owner_id === session?.user &&
                project.status === "Draft" &&
                (!project.stage || project.stage === "Draft") && (
                  <button disabled={busy} className="primary" onClick={save}>
                    {a.draft}
                  </button>
                )}
              <span role="status">{message}</span>
            </section>
          )}
          <div className="flex justify-between items-center mb-5">
            <button
              onClick={() => {
                if (project) {
                  show(true);
                  return;
                }
                V(undefined);
                N("");
              }}
            >
              <ArrowLeft size={17} />
              {project ? a.dashboard : t.back}
            </button>
            <small>{review.failed ? t.fail : t.local}</small>
          </div>
          <Ask
            key={project?.id || "guest"}
            lang={lang}
            title={project?.title || t.original}
            project={project?.id}
            sample={
              !project
                ? {
                    id: {
                      title: t.original,
                      name: "",
                      request: raw,
                      language: lang,
                    },
                    f: initial(),
                  }
                : undefined
            }
          />
          <div className="flex overflow-auto tabs">
            {[t.original, ...t.tabs].map((s, i) => (
              <button
                key={s}
                className={
                  (i === 0 ? "mobile " : "") +
                  ((source ? 0 : tab + 1) === i ? "active" : "")
                }
                onClick={() => {
                  S(i === 0);
                  if (i) T(i - 1);
                  N("");
                }}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="panes">
            <section className={source ? "" : "hide"}>
              <h3>{t.original}</h3>
              {review.lines.map((s, i) => (
                <div key={i}>
                  <button
                    key={i}
                    id={"l" + (i + 1)}
                    className={"sentence " + (line === i + 1 ? "selected" : "")}
                    onClick={() => {
                      H(i + 1);
                      S(false);
                      T(0);
                      F("");
                    }}
                  >
                    <small>{i + 1}</small>
                    <span>
                      <Mark text={s} />
                      {!items.some((x) => x.line === i + 1) && (
                        <small> · {t.unused}</small>
                      )}
                    </span>
                  </button>
                  <SentenceTools
                    text={s}
                    line={i + 1}
                    lang={lang}
                    override={overrides[i + 1]}
                    provider={provider}
                    change={(l) => {
                      const next = { ...overrides };
                      if (l) next[i + 1] = l;
                      else delete next[i + 1];
                      override(next);
                      const updated = project
                        ? projectReview(project, next)
                        : analyze(raw, accepted, next);
                      updated.items.forEach((x) => {
                        if (
                          accepted.some(
                            (y) =>
                              y.line === x.line && y.category === x.category,
                          )
                        )
                          x.status = "unclear";
                      });
                      V({ ...review, ...updated });
                    }}
                  />
                </div>
              ))}
            </section>
            <section className={source ? "hide" : ""}>
              {tab === 0 ? (
                <>
                  <div className="flex gap-2 flex-wrap mb-5">
                    {states.map((s, i) => {
                      const Icon = icons[i];
                      return (
                        <button
                          key={s}
                          aria-pressed={filter === s}
                          className={"badge " + s}
                          onClick={() => F(filter === s ? "" : s)}
                        >
                          <Icon size={16} />
                          {t[s]} {items.filter((x) => x.status === s).length}
                        </button>
                      );
                    })}
                  </div>
                  {review.proposed?.map((s, i) => (
                    <article key={i}>
                      {t.suggest} · {t.cats[s.category]}
                      <blockquote>{review.lines[s.line - 1]}</blockquote>
                      <button
                        onClick={() => {
                          const next = [...accepted, s];
                          A(next);
                          const updated = analyze(raw, next, overrides);
                          updated.items.forEach((x) => {
                            if (
                              next.some(
                                (y) =>
                                  y.category === x.category &&
                                  y.line === x.line,
                              )
                            )
                              x.status = "unclear";
                          });
                          V({
                            ...updated,
                            proposed: review.proposed?.filter((y) => y !== s),
                          });
                        }}
                      >
                        {t.accept}
                      </button>
                    </article>
                  ))}
                  {items
                    .filter((x) => !filter || x.status === filter)
                    .map((x) => {
                      const idx = states.findIndex((s) => s === x.status),
                        Icon = icons[idx];
                      return (
                        <article
                          key={x.category + "-" + x.line}
                          className={line && line === x.line ? "selected" : ""}
                        >
                          <div className="flex justify-between items-center gap-2">
                            <b>{t.cats[x.category]}</b>
                            <span className={"badge " + x.status}>
                              <Icon size={15} />
                              {t[states[idx]]}
                            </span>
                          </div>
                          {!x.line &&
                            x.quote &&
                            project?.accepted_replies
                              ?.filter((r) => r.category === x.category)
                              .slice(-1)
                              .map((r) => (
                                <div key={r.at}>
                                  <small>
                                    R{r.round} ·{" "}
                                    {r.source === "pasted" ? t.added : r.person}{" "}
                                    · {stamp(r.at, lang)}
                                  </small>
                                  <p>
                                    {r.question}{" "}
                                    {["A", "B"].includes(r.option)
                                      ? r.option
                                      : ""}
                                  </p>
                                  <blockquote>{r.text}</blockquote>
                                </div>
                              ))}
                          {x.line > 0 && (
                            <button
                              className="quote"
                              onClick={() => {
                                H(x.line);
                                S(matchMedia("(max-width: 760px)").matches);
                                setTimeout(
                                  () =>
                                    document
                                      .getElementById("l" + x.line)
                                      ?.scrollIntoView({ block: "center" }),
                                  30,
                                );
                              }}
                            >
                              <small>#{x.line}</small>
                              <span>
                                <Mark text={x.quote} />
                              </span>
                            </button>
                          )}
                          {x.status !== "confirmed" && (
                            <p>
                              {x.conflict
                                ? t.conflict + " · "
                                : x.neg
                                  ? t.neg + " · "
                                  : ""}
                              {t.questions[x.category]}
                            </p>
                          )}
                        </article>
                      );
                    })}
                </>
              ) : (
                <>
                  <div className="flex justify-between items-center">
                    <h3>{t.tabs[tab]}</h3>
                    <button className="primary" onClick={copy}>
                      <Copy size={16} />
                      {t.copy}
                    </button>
                  </div>
                  <p role="status">
                    {notice ||
                      (tab !== 3 && (value === output ? t.edit : t.added))}
                  </p>
                  <textarea
                    className="output"
                    readOnly={
                      !!project &&
                      (project.owner_id !== session?.user ||
                        project.status === "Closed" ||
                        (!!project.stage && project.stage !== "Draft") ||
                        busy)
                    }
                    aria-label={t.tabs[tab]}
                    value={value}
                    onChange={(e) => {
                      msg("");
                      E({ ...edits, [key]: e.target.value });
                      N("");
                    }}
                  />
                </>
              )}
            </section>
          </div>
        </main>
      )}
    </div>
  );
}
