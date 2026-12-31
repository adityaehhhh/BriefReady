"use client";
import {
  PaymentPanel,
  TermsForm,
  termsInput,
  launch,
} from "./payments/Payment";
import paymentWords from "./payments/words.json";
import { Pictures } from "./pictures/Pictures";
import { Ask } from "./chat/Ask";
import { LanguageMenu } from "./LanguageMenu";
import { native, stamp, parseLanguage, digits } from "./languages";

import { useState, useEffect, useRef } from "react";
import {
  FileText,
  Sun,
  Moon,
  RefreshCcw,
  Link2,
  Lock,
  ArrowRight,
} from "lucide-react";
import {
  advance,
  initial,
  copyFor,
  scope,
  priority,
  ready,
  question,
  uncertain,
  type Flow,
  type Action,
  type Identity,
  type Role,
  type Question,
} from "./flow";
import { labels, statusText, eventText } from "./flowLabels";
import { Summary, History } from "./Scope";
import type { Language } from "./workspace";
import "./conversation.css";
import { needsAck } from "./flow";
type Data = {
  paymentsEnabled?: boolean;
  identity: Identity;
  flow: Flow;
  email?: string;
  link?: string;
  translator?: string;
};
type Send = (
  action: Action,
  role?: Role,
  revision?: number,
) => Promise<boolean>;
type Panel = {
  paymentsEnabled?: boolean;
  token?: string;
  id: Identity;
  f: Flow;
  lang: Language;
  send: Send;
  demo: boolean;
  busy: boolean;
};
const example: Identity = {
  name: "Maya Patel",
  title: "Juniper Bakery",
  language: "English",
  request:
    "We need a website for our bakery. Include a contact form. We want a clean, modern design. We will provide photos. Our budget is ₹40,000.",
};
function seed(l: Language): Data {
  const sample = {
    ...example,
    language: l,
    request: l === "English" ? example.request : copyFor(l).example,
  };
  const linked = advance(initial(), sample, "owner", { kind: "link" });
  return {
    identity: sample,
    flow: advance(linked, sample, "owner", { kind: "round", categories: [5] }),
  };
}
export default function Conversation({
  project,
  demo = false,
}: {
  project?: string;
  demo?: boolean;
}) {
  const [data, set] = useState<Data>(),
    [lang, L] = useState<Language>("English"),
    [dark, D] = useState(false),
    [busy, B] = useState(false),
    [notice, N] = useState(""),
    [expired, X] = useState(false),
    [renew, Y] = useState(false),
    [reset, Z] = useState(0);
  const rev = useRef(0),
    lock = useRef(false),
    raw = useRef(""),
    started = useRef(false);
  const [link, U] = useState(""),
    t = labels(lang);
  async function send(a: Action, role: Role = "owner", expected = rev.current) {
    if (lock.current) return false;
    const read = a.kind === "read";
    if (!read) {
      lock.current = true;
      B(true);
      N("");
    }
    try {
      if (demo) {
        if (!data) return false;
        const flow = advance(
          data.flow,
          data.identity,
          role,
          a,
          a.kind === "approve" && a.code === "123456",
        );
        rev.current = flow.revision;
        set({ ...data, flow });
        return true;
      }
      const response = await fetch("/api/flow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(project ? { id: project } : { token: raw.current }),
          revision: expected,
          action: a,
        }),
      });
      const result = await response.json();
      if (read && (lock.current || rev.current !== expected)) return false;
      if (response.status === 410 || (a.kind === "renew" && result.renew)) {
        X(true);
        set(undefined);
        rev.current = result.revision || 0;
        Y(!!result.renew);
        if (result.language) L(result.language);
        return response.ok;
      }
      if (result.flow) {
        if (!started.current) {
          L(
            project
              ? parseLanguage(new URLSearchParams(location.search).get("lang"))
              : result.identity.language,
          );
          started.current = true;
        }
        rev.current = result.flow.revision;
        set(result);
        if (result.checkout) {
          const fail = () => N(paymentWords[lang].error);
          void launch(
            result.checkout,
            async (action) => {
              if (!(await send(action, "client"))) fail();
            },
            fail,
          ).catch(fail);
        }
        if (result.link) U(result.link);
        if (a.kind === "revoke") U("");
      }
      if (!response.ok) {
        if ([401, 403, 404].includes(response.status)) set(undefined);
        if (response.status === 409 && !result.flow) started.current = false;
        const errors: Record<number, string> = {
          400: t(
            "Check the code or answer and try again.",
            "Code ya jawaab phir check karein.",
          ),
          409: t(
            "Someone else saved first. Review the latest version before retrying.",
            "Naya version dekhein aur phir save karein.",
          ),
          422: t(
            "Check the current step and enter a valid change.",
            "Is step par sahi badlaav daalein.",
          ),
          429: t(
            "Too many attempts. Wait a minute.",
            "Ek minute baad phir try karein.",
          ),
          502: t(
            "Code delivery failed. Try again.",
            "Code nahi gaya. Phir try karein.",
          ),
          503: t(
            "Service unavailable. Please retry.",
            "Service abhi nahi chal rahi.",
          ),
        };
        N(
          errors[response.status] ||
            t(
              "Invalid link, closed project or access denied.",
              "Link ya access available nahi hai.",
            ),
        );
        return false;
      }
      return true;
    } catch {
      N(
        t(
          "Could not save or load. Refresh and check your connection.",
          "Save ya load nahi hua. Connection check karein.",
        ),
      );
      return false;
    } finally {
      if (!read) {
        lock.current = false;
        B(false);
      }
    }
  }
  useEffect(() => {
    if (demo) {
      const preferred = reset
        ? lang
        : parseLanguage(localStorage.getItem("briefready-ui"));
      L(preferred);
      const s = seed(preferred);
      set(s);
      rev.current = s.flow.revision;
      return;
    }
    if (!project) raw.current = location.hash.slice(1);
    const changed = () => location.reload();
    window.addEventListener("hashchange", changed);
    void send({ kind: "read" });
    const timer = setInterval(() => {
      if (!document.hidden && !lock.current) void send({ kind: "read" });
    }, 3500);
    return () => {
      clearInterval(timer);
      window.removeEventListener("hashchange", changed);
    };
  }, [reset]);
  const panel = data && {
    paymentsEnabled: data.paymentsEnabled,
    token: !demo && !project ? raw.current : undefined,
    f: data.flow,
    id: data.identity,
    lang,
    send,
    demo,
    busy,
  };
  return (
    <div className={"conversation " + (dark ? "dark" : "")}>
      <header>
        <nav className="line">
          <a href="/" className="flex items-center gap-2">
            <span className="logo">
              <FileText size={21} />
            </span>
            <strong>BriefReady</strong>
          </a>
          <div className="flex items-center gap-4">
            {demo && (
              <button
                onClick={() => {
                  Z(reset + 1);
                  N("");
                }}
              >
                <RefreshCcw size={16} />
                {t("Reset", "Reset karein")}
              </button>
            )}
            <LanguageMenu
              lang={lang}
              change={(l) => {
                L(l);
                N("");
              }}
            />
            <button aria-label={copyFor(lang).theme} onClick={() => D(!dark)}>
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </div>
        </nav>
      </header>
      <main className={demo ? "duo" : project ? "desk" : "handset"}>
        {project && (
          <a href="/?account=open">← {t("Dashboard", "Dashboard")}</a>
        )}
        {demo && (
          <small className="eyebrow">
            {t(
              "LIVE DEMO · SAMPLE DATA · NOTHING SAVED",
              "LIVE DEMO · SAMPLE DATA · KUCH SAVE NAHI HOTA",
            )}
          </small>
        )}
        {data && (
          <div className="line">
            <h1>{data.identity.title}</h1>
            <span className="badge confirmed">
              {statusText(lang, data.flow.stage)}
            </span>
          </div>
        )}
        {expired ? (
          <section>
            {renew ? (
              t("New link requested.", "Naya link maanga hai.")
            ) : (
              <>
                <h2>{t("This link expired", "Link expire ho gaya")}</h2>
                <button onClick={() => send({ kind: "renew" }, "client")}>
                  {t("Request a new link", "Naya link maangein")}
                </button>
              </>
            )}
          </section>
        ) : !panel && !notice ? (
          <p>{t("Loading…", "Load ho raha hai…")}</p>
        ) : null}
        {notice && (
          <div role="alert">
            {notice}
            <button
              onClick={() => {
                N("");
                if (!demo) void send({ kind: "read" });
              }}
            >
              {t("Dismiss", "Hatayein")}
            </button>
          </div>
        )}
        {panel && (
          <div className={demo ? "columns" : ""} key={reset}>
            {(demo || project) && (
              <div>
                {demo && <h2>{t("Developer", "Developer")}</h2>}
                <Ask
                  lang={lang}
                  title={panel.id.title}
                  project={project}
                  sample={demo ? panel : undefined}
                />
                <Owner
                  project={project}
                  {...panel}
                  link={link}
                  email={data?.email}
                  translator={data?.translator}
                />
              </div>
            )}
            {(demo || !project) && (
              <div className={demo ? "phone" : ""}>
                {demo && <b>{t("Client preview", "Client preview")}</b>}
                <Client {...panel} />
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
function Compose({
  id,
  f,
  lang,
  link,
  email,
}: {
  id: Identity;
  f: Flow;
  lang: Language;
  link: string;
  email?: string;
}) {
  const t = labels(lang),
    round = f.rounds.at(-1);
  const [reminder, R] = useState(false),
    [copied, C] = useState("");
  function build(l: Language) {
    const w = labels(l);
    const intro = reminder
      ? w("A friendly reminder about", "Ek chhota reminder")
      : ["Payment pending", "Ready to approve"].includes(f.stage)
        ? w("Please review the summary for", "Summary check karein")
        : w("Could you clarify these points for", "In baaton ko clear karein");
    return (
      (l === "Japanese"
        ? id.name + " 様\n"
        : w("Hi ", "Namaste ") + id.name + ",\n") +
      (l === "Japanese"
        ? "「" + id.title + "」" + intro + "。"
        : intro + " " + id.title + "?") +
      "\n" +
      (f.stage === "Sent"
        ? round?.questions
            .filter((q) => q.answer?.status !== "accepted")
            .map(
              (q, i) =>
                i +
                1 +
                ". " +
                (q.picture ? q.text : copyFor(l).questions[q.category]),
            )
            .join("\n") + "\n"
        : "") +
      link
    );
  }
  const [text, E] = useState<string>();
  const body = text ?? build(id.language);
  return (
    <details open>
      <summary>
        {t("Message to client", "Client ke liye message")} ·{" "}
        {native[id.language]}
      </summary>
      <textarea
        value={body}
        onChange={(e) => {
          E(e.target.value);
          C("");
        }}
        aria-label={t("Message", "Message")}
      />
      {lang !== id.language && (
        <p>
          {t("Original draft meaning", "Original draft ka matlab")} ·{" "}
          {build(lang)}
        </p>
      )}
      <div className="line">
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(body);
              C(copyFor(lang).copied);
            } catch {
              C(copyFor(lang).error);
            }
          }}
        >
          {copied || copyFor(lang).copy}
        </button>
        <a
          href={"https://wa.me/?text=" + encodeURIComponent(body)}
          target="_blank"
          rel="noreferrer"
        >
          WhatsApp ↗
        </a>
        <a
          href={
            "mailto:" +
            email +
            "?subject=" +
            encodeURIComponent(id.title) +
            "&body=" +
            encodeURIComponent(body)
          }
        >
          {t("Email", "Email")} ↗
        </a>
        {f.stage === "Sent" && (
          <button
            onClick={() => {
              R(!reminder);
              E(undefined);
              C("");
            }}
          >
            {reminder
              ? t("Original draft", "Original draft")
              : t("Draft reminder", "Reminder likhein")}
          </button>
        )}
      </div>
      <small>
        {t(
          "You send this message. Nothing is sent automatically.",
          "Aap khud bhejein. Message automatic nahi jaata.",
        )}
      </small>
    </details>
  );
}
function Owner({
  paymentsEnabled,
  project,
  id,
  f,
  lang,
  send,
  demo,
  busy,
  link,
  email,
  translator,
}: Panel & {
  project?: string;
  link: string;
  email?: string;
  translator?: string;
}) {
  const t = labels(lang),
    c = copyFor(lang),
    round = f.rounds.at(-1),
    opened = scope(id, f).open;
  const [chosen, choose] = useState<number[]>([]),
    [linkCopy, LC] = useState("");
  const can =
    ready(f) && ["Draft", "Replied", "Change requested"].includes(f.stage);
  const previous = f.versions.at(-1)?.scope;
  const seed = f.proposal;
  const terms = {
    deliverables: t("Deliverables", "Kya milega"),
    exclusions: t("Exclusions", "Kya shaamil nahi hai"),
    amount: t("Amount and currency", "Amount aur currency"),
    terms: t("Terms", "Shartein"),
  };
  return (
    <>
      {!demo && (
        <section>
          <h2>
            <Link2 size={20} />{" "}
            {t("Private client link", "Private client link")}
          </h2>
          <p>
            {id.name} · {email} · {native[id.language]}
          </p>
          {f.renew && (
            <p>
              {t(
                "The client requested a new link.",
                "Client ko naya link chahiye.",
              )}
            </p>
          )}
          {f.expires && (
            <small>
              {t("Expires", "Expiry")} · {stamp(f.expires, lang)}
            </small>
          )}
          <div className="line">
            <button
              disabled={busy}
              onClick={() => {
                LC("");
                void send({ kind: "link" });
              }}
            >
              {f.expires
                ? t("Replace link", "Link badlein")
                : t("Create private link", "Link banayein")}
            </button>
            {f.expires && (
              <button disabled={busy} onClick={() => send({ kind: "revoke" })}>
                {t("Revoke link", "Link hataayein")}
              </button>
            )}
          </div>
          <small>
            {t(
              "Save the link now. Only its hash is stored. Replacing it disables the old link.",
              "Abhi link save karein. Sirf hash save hota hai. Naya link purana band karega.",
            )}
          </small>
          {link && (
            <>
              <input
                aria-label="URL"
                value={link}
                readOnly
                onFocus={(e) => e.target.select()}
              />
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    LC(c.copied);
                  } catch {
                    LC(c.error);
                  }
                }}
              >
                {linkCopy || t("Copy link", "Link copy karein")}
              </button>
              <Compose
                key={f.stage + link + f.rounds.length}
                {...{ id, f, lang, link, email }}
              />
            </>
          )}
        </section>
      )}
      <details>
        <summary>{c.original}</summary>
        <blockquote>{id.request}</blockquote>
      </details>
      {project && <Pictures id={project} {...{ lang, f, send, can }} />}
      {round && (
        <section>
          <h2>
            {t("Round", "Round")} {f.rounds.length} ·{" "}
            {t("Review replies", "Jawaab dekhein")}
          </h2>
          {round.questions.map((q, i) => (
            <Review
              key={f.rounds.length + "-" + i}
              {...{ id, f, lang, send, demo, busy, q, i }}
            />
          ))}
        </section>
      )}
      {can && (
        <section>
          <h2>{t("Next questions", "Agle sawaal")}</h2>
          <p>
            {t(
              "Select up to five. Starting blockers come first, then cost and preferences.",
              "Paanch tak chunein. Pehle shuru karne ke sawaal, phir kharcha aur preference.",
            )}
          </p>
          {priority
            .filter((i) => opened.includes(i))
            .map((i) => {
              const q = question({ ...id, language: lang }, i);
              return (
                <div key={i} className="topic">
                  <label>
                    <input
                      type="checkbox"
                      checked={chosen.includes(i)}
                      disabled={!chosen.includes(i) && chosen.length >= 5}
                      onChange={(e) =>
                        choose(
                          e.target.checked
                            ? [...chosen, i]
                            : chosen.filter((j) => i !== j),
                        )
                      }
                    />{" "}
                    {c.questions[i]}
                  </label>
                  {q.options.length > 0 && (
                    <small>
                      {t("Two readings", "Do matlab")} · {q.quote}
                      <br />A · {q.options[0]}
                      <br />B · {q.options[1]}
                    </small>
                  )}
                </div>
              );
            })}
          {!opened.length && <p>{c.none}</p>}
          {!!opened.length && (
            <button
              className="primary"
              disabled={busy || !chosen.length}
              onClick={async () => {
                if (await send({ kind: "round", categories: chosen }))
                  choose([]);
              }}
            >
              {t("Open round", "Round shuru karein")} · {chosen.length}/5{" "}
              <ArrowRight size={16} />
            </button>
          )}
        </section>
      )}
      {can && (
        <section>
          <h2>{t("Prepare approval", "Approval taiyaar karein")}</h2>
          <p>
            {t(
              "Accepted replies are included. Enter proposed changes below. Blank fields stay open.",
              "Maane gaye jawaab shaamil hain. Neeche proposal likhein. Khali details baaki rahengi.",
            )}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget),
                get = (k: string) => String(d.get(k));
              void send({
                kind: "propose",
                deliverables: get("deliverables"),
                exclusions: get("exclusions"),
                amount: get("amount"),
                terms: get("terms"),
                advance: termsInput(d),
              });
            }}
          >
            {(Object.keys(terms) as (keyof typeof terms)[]).map((k) => (
              <label key={k}>
                {terms[k]}
                <input
                  maxLength={k === "amount" ? 120 : 1500}
                  name={k}
                  defaultValue={seed?.[k]}
                  placeholder={c.tbc}
                />
              </label>
            ))}
            {!demo && (
              <TermsForm
                lang={lang}
                enabled={paymentsEnabled}
                seed={
                  f.stage === "Change requested" && !f.versions.length
                    ? seed?.advance
                    : undefined
                }
              />
            )}
            <details>
              <summary>{t("Check source details", "Source dekhein")}</summary>
              <Summary
                id={id}
                lang={lang}
                scope={{
                  ...scope(id, f),
                  deliverables: "",
                  amount: "",
                  terms: "",
                  exclusions: "",
                }}
              />
            </details>
            <button disabled={busy} className="primary">
              {t("Share for approval", "Approval ke liye share karein")}
            </button>
          </form>
        </section>
      )}
      {f.proposal &&
        ["Payment pending", "Ready to approve", "Approved"].includes(
          f.stage,
        ) && (
          <section>
            <h2>{t("Client summary", "Client summary")}</h2>
            {translator &&
              f.stage === "Ready to approve" &&
              !f.proposal.translation && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm(c.ai + " " + translator + "? " + c.warn))
                      void send({ kind: "translate", consent: true });
                  }}
                >
                  {t("Translate", "Translate karein")} · {native[id.language]}
                </button>
              )}
            <Summary
              id={id}
              lang={lang}
              scope={f.proposal}
              previous={
                f.stage === "Approved" ? f.versions.at(-2)?.scope : previous
              }
            />
            <Change {...{ id, f, lang, send, demo, busy }} role="owner" />
          </section>
        )}
      <PaymentPanel {...{ f, id, lang, busy, send, paymentsEnabled }} />
      <History {...{ f, id, lang }} />
      <Timeline {...{ f, id, lang }} />
    </>
  );
}
function Review({
  id,
  f,
  lang,
  send,
  busy,
  q,
  i,
}: Panel & { q: Question; i: number }) {
  const t = labels(lang),
    a = q.answer;
  const old =
    q.previous.at(-1)?.text ||
    scope(id, { ...f, rounds: f.rounds.slice(0, -1) }).facts.find(
      (x) => x.category === q.category,
    )?.text ||
    q.quote ||
    copyFor(lang).tbc;
  return (
    <article>
      <b>
        {i + 1}. {q.picture ? q.text : copyFor(lang).questions[q.category]}
        {q.picture && (
          <blockquote>
            #{q.picture.n} · {q.quote}
          </blockquote>
        )}
        {!q.picture && q.text !== copyFor(lang).questions[q.category] && (
          <small>
            {t("Original wording", "Original text")} · {q.text}
          </small>
        )}
      </b>
      {a && (
        <>
          <div className="compare">
            <div>
              <small>{t("Previous", "Pehle")}</small>
              <blockquote>{old}</blockquote>
            </div>
            <div>
              <small>
                {a.source === "pasted"
                  ? copyFor(lang).added
                  : t("Client reply", "Client ka jawaab")}
              </small>
              <blockquote>{a.text}</blockquote>
            </div>
          </div>
          <small>
            {a.source === "pasted" ? t("Developer", "Developer") : a.person} ·{" "}
            {stamp(a.at, lang)}{" "}
            {a.option &&
              " · " +
                (a.option === "unknown"
                  ? t("I don't know", "Mujhe pata nahi")
                  : a.option === "other"
                    ? t("Something else", "Kuch aur")
                    : a.option)}
          </small>
          {uncertain(a, q.category) && <p>{copyFor(lang).tbc}</p>}
          {a.status === "accepted" && <p>✓ {t("Accepted", "Maan liya")}</p>}
          {a.status === "rejected" && (
            <p>
              {t("Returned", "Wapas bheja")} · {a.reason}
            </p>
          )}
          {a.status === "submitted" && (
            <div className="line">
              <button
                disabled={busy}
                onClick={() => send({ kind: "accept", index: i })}
              >
                {t("Accept reply", "Jawaab maanein")}
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send({
                    kind: "reject",
                    index: i,
                    reason: String(new FormData(e.currentTarget).get("reason")),
                  });
                }}
              >
                <input
                  required
                  name="reason"
                  maxLength={1500}
                  placeholder={t("Reason for rejection", "Wajah")}
                  aria-label={t("Reason for rejection", "Wajah")}
                />
                <button disabled={busy}>
                  {t("Return for revision", "Sudhaarne ko bhejein")}
                </button>
              </form>
            </div>
          )}
        </>
      )}
      {(!a || a.status === "rejected") && (
        <details>
          <summary>
            {t(
              "Paste a reply received elsewhere",
              "Baahar ka reply paste karein",
            )}
          </summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send({
                kind: "paste",
                index: i,
                text: String(new FormData(e.currentTarget).get("text")),
              });
            }}
          >
            <textarea
              name="text"
              required
              maxLength={1500}
              aria-label={t("External reply", "Baahar ka jawaab")}
            />
            <button disabled={busy}>
              {t("Record pasted reply", "Reply jodein")}
            </button>
          </form>
        </details>
      )}
    </article>
  );
}
function Change({ send, lang, role, busy }: Panel & { role: Role }) {
  const t = labels(lang);
  return (
    <details>
      <summary>{t("Request a change", "Badlaav maangein")}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(
            {
              kind: "change",
              reason: String(new FormData(e.currentTarget).get("reason")),
            },
            role,
          );
        }}
      >
        <textarea
          name="reason"
          aria-label={t("Change details", "Kya badalna hai")}
          required
          maxLength={1500}
        />
        <button disabled={busy}>
          {t("Submit change request", "Badlaav bhejein")}
        </button>
      </form>
    </details>
  );
}
function Timeline({ f, lang }: { f: Flow; lang: Language; id: Identity }) {
  const t = labels(lang);
  return (
    <section>
      <h2>{t("Timeline", "Project history")}</h2>
      {f.rounds.map((r, i) => (
        <details key={r.at}>
          <summary>
            {t("Round", "Round")} {i + 1}
          </summary>
          {r.questions.map((q) => (
            <article key={q.category}>
              <b>{q.picture ? q.text : copyFor(lang).questions[q.category]}</b>
              {q.picture && (
                <blockquote>
                  #{q.picture.n} · {q.quote}
                </blockquote>
              )}
              {!q.picture && q.text !== copyFor(lang).questions[q.category] && (
                <small>
                  {t("Original wording", "Original text")} · {q.text}
                </small>
              )}
              {[...q.previous, q.answer].map((a, j) =>
                a && a.status !== "draft" ? (
                  <blockquote key={j}>
                    {a.text}
                    <small>
                      {a.source === "pasted"
                        ? t("Developer", "Developer")
                        : a.person}{" "}
                      · {stamp(a.at, lang)} ·{" "}
                      {["A", "B"].includes(a.option) ? a.option : ""} {a.reason}
                    </small>
                  </blockquote>
                ) : null,
              )}
            </article>
          ))}
        </details>
      ))}
      {[...f.events].reverse().map((e, i) => (
        <article key={i}>
          <small>{stamp(e.at, lang)}</small>
          {t(...eventText[e.kind])} {e.detail}
        </article>
      ))}
    </section>
  );
}
function Client(props: Panel) {
  const { f, id, lang, demo } = props,
    t = labels(lang),
    round = f.rounds.at(-1);
  const [index, I] = useState(-1),
    [typing, typingChanged] = useState(false);
  const first =
    round?.questions.findIndex(
      (q) => !q.answer || ["rejected", "draft"].includes(q.answer.status),
    ) ?? -1;
  const i =
    index >= 0 && round?.questions[index] ? index : first >= 0 ? first : 0;
  const q = round?.questions[i];
  const current =
    f.stage === "Payment pending" ||
    f.stage === "Ready to approve" ||
    f.stage === "Approved";
  return (
    <>
      <small>
        {t("For", "Ke liye")} {id.name} · {native[id.language]}
      </small>
      <Ask
        lang={lang}
        title={id.title}
        side="client"
        token={props.token}
        sample={demo ? props : undefined}
        index={i}
      />
      {props.token && (
        <Pictures token={props.token} {...{ lang, f }} send={props.send} />
      )}
      {q && round && ["Sent", "Replied"].includes(f.stage) && (
        <section>
          <h2>
            {t("Round", "Round")} {f.rounds.length}
          </h2>
          <div className="numbers">
            {round.questions.map((item, j) => (
              <button
                key={j}
                disabled={props.busy || typing}
                aria-pressed={j === i}
                onClick={() => I(j)}
              >
                {j + 1}
                {["submitted", "accepted"].includes(item.answer?.status || "")
                  ? " ✓"
                  : ""}
              </button>
            ))}
          </div>
          <Reply
            key={
              f.rounds.length +
              "-" +
              i +
              "-" +
              (q.answer?.status === "rejected" ? q.answer.reason : "")
            }
            {...props}
            q={q}
            i={i}
            typingChanged={typingChanged}
            next={() => I(-1)}
          />
        </section>
      )}
      {f.stage === "Draft" && (
        <section>{t("No questions yet.", "Abhi sawaal nahi hain.")}</section>
      )}
      {f.stage === "Change requested" && (
        <section>
          {t(
            "The developer will review the change.",
            "Developer badlaav dekhenge.",
          )}
          <blockquote>
            {f.events.filter((e) => e.kind === "change").at(-1)?.detail}
          </blockquote>
        </section>
      )}
      {!current && <PaymentPanel {...props} />}
      {current && f.proposal && (
        <section>
          <h2>
            {f.stage === "Approved"
              ? t("Approved", "Confirm ho gaya")
              : t("Review your brief", "Brief check karein")}
          </h2>
          <Summary
            scope={f.proposal}
            previous={f.versions.at(f.stage === "Approved" ? -2 : -1)?.scope}
            {...{ id, lang }}
          />
          <PaymentPanel key={f.offer} {...props} />
          {f.stage === "Ready to approve" && <Confirm {...props} />}
          <Change {...props} role="client" />
        </section>
      )}
      <History {...{ f, id, lang }} />
      {!demo && <Timeline {...{ f, id, lang }} />}
    </>
  );
}
function Reply({
  q,
  id,
  i,
  next,
  send,
  lang,
  f,
  busy,
  typingChanged,
}: Panel & {
  q: Question;
  i: number;
  next: () => void;
  typingChanged: (v: boolean) => void;
}) {
  const t = labels(lang),
    a = q.answer,
    c = copyFor(lang);
  const [option, O] = useState<ActionOption>(
    (a?.source === "client" ? a.option : "") as ActionOption,
  );
  const [text, E] = useState(
    a?.source === "client" && (!a.option || a.option === "other") ? a.text : "",
  );
  const [dirty, D] = useState(false),
    [saving, S] = useState(false),
    [saved, V] = useState(false);
  const base = useRef(f.revision);
  const [failed, failedSave] = useState(false);
  useEffect(() => {
    typingChanged(dirty || saving);
    return () => typingChanged(false);
  }, [dirty, saving]);
  useEffect(() => {
    if (!dirty && !saving && a?.source === "client") {
      O(a.option as ActionOption);
      E(a.option === "other" ? a.text : "");
    }
  }, [a?.at]);
  const has = q.options.length > 0,
    free = !has || option === "other";
  const localized =
    q.picture || lang === id.language
      ? q
      : question({ ...id, language: lang }, q.category);
  function edit() {
    if (!dirty) base.current = f.revision;
    D(true);
    V(false);
  }
  useEffect(() => {
    if (!dirty || busy || saving) return;
    const timer = setTimeout(async () => {
      S(true);
      const result = await send(
        { kind: "draft", index: i, text, option },
        "client",
        base.current,
      );
      D(false);
      S(false);
      V(result);
      failedSave(!result);
    }, 500);
    return () => clearTimeout(timer);
  }, [dirty, text, option, busy, saving]);
  return (
    <>
      <h3>{localized.text}</h3>
      {localized.text !== q.text && (
        <small>
          {t("Original wording", "Original text")} · {q.text}
        </small>
      )}
      {q.quote && (
        <blockquote>
          {q.picture && <>#{q.picture.n} · </>}
          {q.quote}
        </blockquote>
      )}
      <details>
        <summary>{t("What does this mean?", "Iska kya matlab hai?")}</summary>
        <p>
          {c.cats[q.category]} · {explain(q.category, lang)}
        </p>
      </details>
      {a?.reason && (
        <p>
          {t("Please revise", "Phir se likhein")} · {a.reason}
        </p>
      )}
      {a?.status === "accepted" ? (
        <p>
          ✓ {a.text} · {t("Accepted", "Maan liya")}
        </p>
      ) : (
        <>
          {a?.source === "pasted" && (
            <blockquote>
              {c.added} · {a.text}
            </blockquote>
          )}
          <fieldset disabled={busy || saving}>
            {has && (
              <small>
                {t(
                  "Two possible readings. Choose only if one fits.",
                  "Do mumkin matlab. Sahi lage tabhi chunein.",
                )}
              </small>
            )}
            {(has ? ["A", "B", "other", "unknown"] : ["other", "unknown"]).map(
              (v, k) => (
                <label className="choice" key={v}>
                  <input
                    type="radio"
                    name={"answer-" + i}
                    checked={option === v}
                    onChange={() => {
                      O(v as ActionOption);
                      edit();
                    }}
                  />
                  {v === "unknown" ? (
                    t("I don't know", "Mujhe pata nahi")
                  ) : v === "other" ? (
                    has ? (
                      t("Something else", "Kuch aur")
                    ) : (
                      t("My answer", "Mera jawaab")
                    )
                  ) : (
                    <>
                      {v} · {localized.options[k] || q.options[k]}
                      {localized.options[k] &&
                        localized.options[k] !== q.options[k] && (
                          <small>
                            {t("Original wording", "Original text")} ·{" "}
                            {q.options[k]}
                          </small>
                        )}
                    </>
                  )}
                </label>
              ),
            )}
            {free && (
              <textarea
                aria-label={t("Answer", "Jawaab")}
                maxLength={1500}
                value={text}
                onChange={(e) => {
                  E(e.target.value);
                  O("other");
                  edit();
                }}
              />
            )}
            {failed && (
              <div>
                <blockquote>
                  {t("Latest saved answer", "Naya saved jawaab")} ·{" "}
                  {a?.text || c.tbc}
                </blockquote>
                <button onClick={edit}>
                  {t("Retry my edit", "Phir save karein")}
                </button>
              </div>
            )}
            <small role="status">
              {dirty || saving
                ? t("Saving…", "Save ho raha hai…")
                : failed
                  ? t("Not saved", "Save nahi hua")
                  : a?.status === "submitted"
                    ? t(
                        "Sent. You can edit until accepted.",
                        "Bhej diya. Accept hone tak badal sakte hain.",
                      )
                    : saved || a?.status === "draft"
                      ? t("Draft saved", "Draft save hua")
                      : ""}
            </small>
            <button
              className="primary"
              disabled={
                failed || dirty || a?.status !== "draft" || !a.text.trim()
              }
              onClick={async () => {
                if (await send({ kind: "submit", index: i }, "client")) next();
              }}
            >
              {t("Send answer", "Jawaab bhejein")}
            </button>
          </fieldset>
        </>
      )}
    </>
  );
}
type ActionOption = Extract<Action, { kind: "draft" }>["option"];
function explain(c: number, l: Language) {
  if (l !== "English" && l !== "Hinglish")
    return (
      labels(l)(
        "Explain what you mean in your own words. You can also leave this undecided.",
        "",
      ) +
      " " +
      labels(l)("Your answer can include an example.", "")
    );
  const examples = [
    "outcome",
    "people using it",
    "screens",
    "actions users can take",
    "text and photos",
    "visual references",
    "date and time zone",
    "spending limit and currency",
    "domain and server",
    "rounds of edits",
    "support after delivery",
    "acceptance checks",
    "files or products",
    "limits and exclusions",
    "who does what",
  ];
  const hg = [
    "maqsad",
    "kaun use karega",
    "screens",
    "user kya kar sakega",
    "text aur photos",
    "look aur references",
    "date aur time zone",
    "kharch ki limit aur currency",
    "domain aur server",
    "kitni baar edits",
    "delivery ke baad support",
    "completion checks",
    "files ya products",
    "kya shaamil nahi hai",
    "kaun kya karega",
  ];
  return labels(l)(
    "Describe the " +
      examples[c] +
      " in your own words. You can leave it undecided.",
    "Apne shabdon mein batayein — " +
      hg[c] +
      ". Baad mein bhi decide kar sakte hain.",
  );
}
function Confirm({ f, id, lang, demo, send, busy }: Panel) {
  const [ack, A] = useState(false),
    [sent, S] = useState(false),
    [code, C] = useState("");
  const t = labels(lang);
  const needed = f.proposal && needsAck(f.proposal);
  return (
    <div className="confirm">
      <p>
        {t(
          "This confirms the displayed brief. It is not a legal signature.",
          "Sirf dikhaya hua brief confirm hoga. Ye legal signature nahi hai.",
        )}
      </p>
      {needed && (
        <label>
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => A(e.target.checked)}
          />{" "}
          {t(
            "I acknowledge the open items. They remain undecided.",
            "Maine baaki faisle dekhe hain. Ye abhi tay nahi hain.",
          )}
        </label>
      )}
      {demo ? (
        <small>
          {t(
            "Demo code · 123456 · No email sent",
            "Demo code · 123456 · Email nahi gaya",
          )}
        </small>
      ) : (
        <button
          disabled={busy}
          onClick={async () => {
            if (await send({ kind: "code" }, "client")) S(true);
          }}
        >
          {sent
            ? t("Resend code", "Code phir bhejein")
            : t("Email approval code", "Email par code bhejein")}
        </button>
      )}
      {sent && (
        <small>
          {t(
            "Code sent to the named approver. Valid for 10 minutes.",
            "Approver ko code gaya. 10 minute tak valid hai.",
          )}
        </small>
      )}
      <label>
        {t("Approval code", "Confirmation code")}
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => C(digits(e.target.value))}
        />
      </label>
      <button
        className="primary"
        disabled={busy || code.length !== 6 || (needed && !ack)}
        onClick={() =>
          send({ kind: "approve", ack, code, language: lang }, "client")
        }
      >
        <Lock size={16} />
        {t("Confirm brief", "Brief confirm karein")}
      </button>
    </div>
  );
}
