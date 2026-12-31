"use client";
import { useState, useRef, useId } from "react";
import { MessagesSquare, ArrowUp, BookOpenText, X, Quote } from "lucide-react";
import { stamp, type Language } from "../languages";
import { copyFor, type Identity, type Flow } from "../flow";
import { labels, accounts } from "../i18n";
import {
  answer,
  type Prompt,
  type Ref,
  type Exchange,
  type Result,
  type Audience,
} from "./answer";
import strings from "./strings.json";
import explanations from "./explanations.json";
import "./ask.css";

type Props = {
  lang: Language;
  title: string;
  project?: string;
  token?: string;
  sample?: { id: Identity; f: Flow };
  index?: number;
  side?: Audience;
};
function Evidence({ source: r, lang }: { source: Ref; lang: Language }) {
  const t = strings[lang],
    c = copyFor(lang);
  const parts: { value: string; highlight: boolean }[] = [];
  let offset = 0;
  for (const value of r.highlights) {
    const start = r.text.indexOf(value, offset);
    if (start < 0) continue;
    if (start > offset)
      parts.push({ value: r.text.slice(offset, start), highlight: false });
    parts.push({ value, highlight: true });
    offset = start + value.length;
  }
  parts.push({ value: r.text.slice(offset), highlight: false });
  return (
    <div className="ask-source">
      <small>
        <Quote size={13} />
        {r.round
          ? labels(lang)("Round", "Round") +
            " " +
            r.round +
            " · " +
            (r.status === "question" ? t.question : t.reply) +
            " " +
            r.index
          : t.request}{" "}
        · {t.lineLabel} {r.line}
        {r.status && r.status !== "question"
          ? " · " +
            (r.status === "pasted"
              ? c.added
              : r.status === "accepted"
                ? t.saved
                : t.pending)
          : ""}
      </small>
      <blockquote dir="auto">
        {parts.map((p, i) =>
          p.highlight ? <mark key={i}>{p.value}</mark> : p.value,
        )}
      </blockquote>
    </div>
  );
}
function ResponseText({
  result,
  lang,
  side,
}: {
  result: Result;
  lang: Language;
  side: Audience;
}) {
  const t = strings[lang],
    c = copyFor(lang);
  if (!result.findings.length) return <p>{t[result.heading]}</p>;
  const groups =
    result.heading === "line"
      ? Array.from(new Set(result.findings.map((x) => x.group)))
      : (["explain", "conflict", "vague", "missing", "details"] as const);
  return (
    <div className="ask-result">
      {result.heading === "meaning" && <b>{t.possible}</b>}
      {groups.map((group) => {
        const entries = result.findings.filter((e) => e.group === group);
        if (!entries.length) return null;
        return (
          <div key={group}>
            <h4 data-group={group}>{t[group]}</h4>
            {entries.map((entry, i) => {
              const cat = entry.category;
              return (
                <div className="ask-point" key={i}>
                  {cat >= 0 && <b>{c.cats[cat]}</b>}
                  {entry.refs.map((ref, j) => (
                    <Evidence key={j} source={ref} lang={lang} />
                  ))}
                  {entry.reason && <p>{t[entry.reason]}</p>}
                  {!!entry.options?.length && (
                    <p>
                      <b>{t.possible}</b>
                      {entry.options.map((v, k) => (
                        <span key={k}>
                          {k ? "B" : "A"} · {v}
                        </span>
                      ))}
                    </p>
                  )}
                  {cat >= 0 && side === "developer" && group !== "details" && (
                    <p className="ask-question">
                      <b>{t.next}</b> {c.questions[cat]}
                    </p>
                  )}
                  {cat === -1 && group === "vague" && <p>{c.hello}</p>}
                  {cat >= 0 && side === "client" && (
                    <p className="ask-question">
                      {t.clientHint} · {explanations[lang][cat]}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      {side === "client" && <small>{t.noPick}</small>}
    </div>
  );
}

export function Ask({
  lang,
  title,
  side = "developer",
  project,
  token,
  sample,
  index = 0,
}: Props) {
  const t = strings[lang],
    a = accounts[lang];
  const [history, H] = useState<Exchange[]>([]),
    [more, M] = useState(false),
    [text, T] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    list = useRef<HTMLDivElement>(null),
    lock = useRef(false),
    label = useId();
  const quick: Prompt[] =
    side === "client"
      ? ["explain", "open", "line"]
      : ["meaning", "problems", "line", "whatChanged"];
  const memory = !!sample;
  async function query(prompt?: string, before?: number) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    E("");
    const oldHeight = list.current?.scrollHeight || 0;
    try {
      let rows: Exchange[] = [];
      if (sample) {
        if (!prompt) return;
        rows = [
          {
            id: history.length + 1,
            created_at: new Date().toISOString(),
            language: lang,
            prompt,
            answer: answer(sample.id, sample.f, side, prompt, index),
          },
        ];
      } else {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: project,
            token,
            prompt,
            before,
            language: lang,
            index,
          }),
        });
        if (!response.ok) {
          if ([401, 403, 404].includes(response.status)) {
            H([]);
            M(false);
          }
          E(response.status === 429 ? a.rate : t.failed);
          return;
        }
        const body = await response.json();
        rows = body.messages;
        if (!prompt) M(body.more);
      }
      if (prompt) {
        T("");
        H((prev) => [...prev, ...rows]);
      } else H((prev) => (before ? [...rows, ...prev] : rows));
      requestAnimationFrame(() => {
        const el = list.current;
        if (!el) return;
        if (before) el.scrollTop = el.scrollHeight - oldHeight;
        else if (el.lastElementChild)
          el.scrollTop = (el.lastElementChild as HTMLElement).offsetTop;
      });
    } catch {
      E(t.failed);
    } finally {
      B(false);
      lock.current = false;
    }
  }
  return (
    <div className="ask-root">
      <button
        type="button"
        className="ask-launch"
        onClick={() => {
          dialog.current?.showModal();
          if (!memory) void query();
        }}
      >
        <MessagesSquare size={18} />
        {t.title}
      </button>
      <dialog
        aria-labelledby={label}
        className="ask-dialog"
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="ask-shell">
          <div className="ask-head">
            <div className="ask-brand">
              <BookOpenText size={22} />
            </div>
            <div>
              <b id={label}>{t.title}</b>
              <small>{title}</small>
            </div>
            <button
              type="button"
              aria-label={t.close}
              onClick={() => dialog.current?.close()}
            >
              <X size={21} />
            </button>
          </div>
          <div className="ask-info">
            {memory ? t.demo : side === "client" ? t.clientPrivacy : t.privacy}
          </div>
          <div
            className="ask-list"
            ref={list}
            tabIndex={0}
            role="log"
            aria-live="polite"
          >
            {more && history[0] && (
              <button
                type="button"
                onClick={() => query(undefined, history[0].id)}
                disabled={busy}
              >
                {t.older}
              </button>
            )}
            {!history.length && !busy && !error && (
              <div className="ask-empty">
                <MessagesSquare size={28} />
                <p>{t.empty}</p>
              </div>
            )}
            {history.map((m) => (
              <div key={m.id} className="ask-exchange">
                <div className="ask-prompt" dir="auto">
                  {m.prompt}
                </div>
                <small>BriefReady · {stamp(m.created_at, lang)}</small>
                <ResponseText result={m.answer} lang={lang} side={side} />
              </div>
            ))}
          </div>
          {error && (
            <div className="ask-info" role="alert">
              {error}
            </div>
          )}
          {busy && <small role="status">{t.waiting}</small>}
          <div className="ask-footer">
            <div className="ask-prompts">
              {quick.map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={busy}
                  onClick={() => query(t[k])}
                >
                  {t[k]}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) void query(text.trim());
              }}
            >
              <input
                type="text"
                autoComplete="off"
                maxLength={600}
                value={text}
                disabled={busy}
                placeholder={t.placeholder}
                aria-label={t.placeholder}
                onChange={(e) => T(e.target.value)}
              />
              <button
                type="submit"
                disabled={busy || !text.trim()}
                aria-label={t.ask}
              >
                <ArrowUp size={20} />
              </button>
            </form>
          </div>
        </div>
      </dialog>
    </div>
  );
}
