import { useEffect, useState } from "react";
import { ArrowRight, Plus, RefreshCw, LogOut, FolderOpen } from "lucide-react";
import { accounts, registry, labels } from "./i18n";
import { Options } from "./LanguageMenu";
import { native, locale, stamp, digits } from "./languages";
import { analyze } from "./core";
import { Ask } from "./chat/Ask";
import { projectReview } from "./projectReview";
import { linkHelp } from "./linkHelp";

import { statusText } from "./flowLabels";
import type { Command, Language, Project, Session } from "./workspace";

export async function api(data: Command): Promise<Session> {
  const res = await fetch("/api/account", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
type Props = {
  lang: Language;
  language: (l: Language) => void;
  session: Session;
  set: (s: Session) => void;
  start: (p?: Project) => void;
  initial?: string;
  back: () => void;
  failed: string;
  stale: boolean;
};
export function Dashboard({
  lang,
  language,
  session: s,
  set,
  start,
  initial,
  back,
  failed,
  stale,
}: Props) {
  const t = accounts[lang],
    copy = registry[lang];
  const [selected, pick] = useState(initial),
    [adding, add] = useState(false),
    [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [recovery, recover] = useState(failed),
    [cooldown, delay] = useState(0),
    [setup, enroll] = useState<Session>();
  const p = s.projects?.find((row) => row.id === selected);
  const owner = p?.owner_id === s.user,
    active = p?.status === "Draft";
  const factor = setup?.factor || s.factor;
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => delay(n => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [selected, adding]);
  async function act(data: Command) {
    if (busy || (data.action === "login" && cooldown)) return;
    recover("");
    wait(true);
    say("");
    try {
      const result = await api(data);
      if (result.redirect) {
        location.assign(result.redirect);
        return;
      }
      if (data.action === "login") {
        delay(60);
        say(t.sent);
        return;
      }
      if (data.action === "enroll") {
        enroll(result);
        return;
      }
      if (data.action === "verify") enroll(undefined);
      if (data.action === "logout") {
        enroll(undefined);
        pick(undefined);
        add(false);
      }
      set(result);
      if (result.created) {
        add(false);
        pick(result.created);
        start(result.projects?.find((p) => p.id === result.created));
      } else if (data.action !== "session" && data.action !== "logout")
        say(t.saved);
    } catch (e) {
      if (e instanceof Error && e.message === "409") {
        try {
          set(await api({ action: "session" }));
          say(t.stale);
        } catch {
          say(t.error);
        }
      } else say(e instanceof Error && e.message === "429" ? t.rate : t.error);
    } finally {
      wait(false);
    }
  }
  function entry(
    label: string,
    send: (value: string) => Command,
    type = "text",
  ) {
    return (
      <form
        className="line"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          await act(send(String(new FormData(form).get("value")).trim()));
        }}
      >
        <input
          name="value"
          required
          type={type}
          maxLength={type === "email" ? 254 : 1500}
          placeholder={label}
          aria-label={label}
        />
        <button className="primary">{label}</button>
      </form>
    );
  }
  const analysis = p ? projectReview(p).items : [];
  const topics = (project: Project) =>
    project.open_topics ??
    Array.from(
      new Set(
        analyze(project.request)
          .items.filter((i) => i.status !== "confirmed")
          .map((i) => i.category),
      ),
    );
  const download = () => {
    if (!p) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
    );
    a.download = "briefready-" + p.id + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <main className="dashboard">
      <div className="line">
        <button
          onClick={() => {
            if (adding || p) {
              add(false);
              pick(undefined);
              say("");
            } else back();
          }}
        >
          ← {adding || p ? t.dashboard : initial ? t.return : t.demo}
        </button>
        {s.user && (
          <button onClick={() => act({ action: "session" })}>
            <RefreshCw size={16} />
            {t.refresh}
          </button>
        )}
        {(s.user || factor) && (
          <button onClick={() => act({ action: "logout" })}>
            <LogOut size={16} />
            {t.logout}
          </button>
        )}
      </div>
      <div role="status">{busy ? t.busy : recovery && !s.user && !factor ? linkHelp(lang, recovery) : notice}</div>
      {stale && p && (
        <section>
          <p>{t.stale}</p>
          <button onClick={back}>{t.return}</button>
          {Object.values(p.edits).map((v, i) => (
            <pre className="whitespace-pre-wrap" key={i}>
              {v}
            </pre>
          ))}
        </section>
      )}
      <fieldset disabled={busy}>
        {s.disabled ? (
          <section>{t.unavailable}</section>
        ) : factor ? (
          <section className="signin">
            <h2>{t.code}</h2>
            {setup?.secret && (
              <p>
                {t.secret}
                <br />
                <code>{setup.secret}</code>
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act({
                  action: "verify",
                  id: factor,
                  code: String(new FormData(e.currentTarget).get("code")),
                });
              }}
            >
              <input
                name="code"
                inputMode="numeric"
                aria-label={t.code}
                required
                onInput={(e) =>
                  (e.currentTarget.value = digits(e.currentTarget.value))
                }
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
              />
              <button className="primary">{t.verify}</button>
            </form>
            {setup && (
              <button onClick={() => enroll(undefined)}>{t.cancel}</button>
            )}
          </section>
        ) : !s.user ? (
          <section className="signin">
            <h2>{t.join}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                localStorage.setItem("briefready-signin-language", lang);
                act({
                  action: "login",
                  language: lang,
                  email: String(new FormData(e.currentTarget).get("email")).trim(),
                });
              }}
            >
              <label>
                {t.email}
                <input
                  required
                  name="email"
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                />
              </label>
              <button className="primary" disabled={cooldown > 0}>
                {t.send}
                {cooldown > 0 && ` (0:${String(cooldown).padStart(2, "0")})`}
                <ArrowRight size={18} />
              </button>
            </form>
            {s.google && (
              <button
                onClick={() => {
                  localStorage.setItem("briefready-signin-language", lang);
                  act({ action: "google" });
                }}
              >
                {t.google}
              </button>
            )}
            <p>{t.privacy}</p>
          </section>
        ) : adding ? (
          <section className="create">
            <h2>{t.new}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  v = (key: string) => String(f.get(key));
                act({
                  action: "create",
                  title: v("title"),
                  client_name: v("name"),
                  client_email: v("email"),
                  client_language: v("language") as Language,
                  request: v("raw"),
                  edits: {},
                });
              }}
            >
              <label>
                {t.title}
                <input required name="title" maxLength={100} />
              </label>
              <label>
                {t.client}
                <input required name="name" maxLength={100} />
              </label>
              <label>
                {t.address}
                <input required name="email" type="email" maxLength={254} />
              </label>
              <label>
                {t.language}
                <select name="language" defaultValue={lang}>
                  <Options />
                </select>
              </label>
              <label>
                {t.clientText}
                <textarea
                  name="raw"
                  required
                  maxLength={8000}
                  placeholder={copy.placeholder}
                />
              </label>
              <small>{t.privacy}</small>
              <button className="primary">
                {t.save}
                <ArrowRight size={16} />
              </button>
            </form>
          </section>
        ) : p ? (
          <>
            <div className="line">
              <h2>{p.title}</h2>
              <span className="badge confirmed">
                {active ? statusText(lang, p.stage || "Draft") : t.Closed}
              </span>
              <button className="primary" onClick={() => start(p)}>
                {t.review} <ArrowRight size={16} />
              </button>
            </div>
            <p>
              {p.client_name} · {p.client_email} · {native[p.client_language]}
            </p>
            <Ask key={p.id} lang={lang} title={p.title} project={p.id} />
            {owner && active && (
              <a
                className="roundLink"
                style={{ color: "var(--blue)", fontWeight: 600 }}
                href={"/rounds/" + p.id + "?lang=" + lang}
              >
                {labels(lang)(
                  "Client rounds & approvals",
                  "Client sawaal aur approval",
                ) + " →"}
              </a>
            )}
            <div className="split">
              <section>
                <h3>
                  {topics(p).length} {t.open}
                </h3>
                {topics(p).map((i) => (
                  <p key={i}>{copy.questions[i]}</p>
                ))}
                <h3>{t.tick}</h3>
                {Array.from(
                  new Set(
                    analysis
                      .filter((i) => i.status === "confirmed")
                      .map((i) => i.category),
                  ),
                ).map((category) => (
                  <label key={category}>
                    <input
                      type="checkbox"
                      disabled={!active}
                      checked={p.checks.some((c) => c.category === category)}
                      onChange={(e) =>
                        act({
                          action: "tick",
                          category,
                          id: p.id,
                          checked: e.target.checked,
                        })
                      }
                    />{" "}
                    {copy.cats[category]} ·{" "}
                    {analysis
                      .filter(
                        (i) =>
                          i.category === category && i.status === "confirmed",
                      )
                      .map((i) => i.quote)
                      .join(" ")}
                  </label>
                ))}
                {!analysis.some((i) => i.status === "confirmed") && (
                  <small>{copy.tbc}</small>
                )}
              </section>
              <section>
                <h3>{t.comments}</h3>
                {[...p.comments]
                  .sort((a, b) => a.created_at.localeCompare(b.created_at))
                  .map((c) => (
                    <article key={c.id}>
                      <small>
                        {c.author === s.user ? t.mine : t.other} ·{" "}
                        {stamp(c.created_at, lang)}
                      </small>
                      <p>{c.body}</p>
                    </article>
                  ))}
                {active && (
                  <div key={p.comments.length}>
                    {entry(t.comment, (body) => ({
                      action: "comment",
                      id: p.id,
                      body,
                    }))}
                  </div>
                )}
                {owner && (
                  <>
                    <h3>{t.team}</h3>
                    {p.project_members.map((m) => (
                      <div key={m.id} className="line">
                        {m.email}{" "}
                        {!m.member_id &&
                          (Date.parse(m.expires_at) < Date.now()
                            ? t.expired
                            : t.pending)}
                        <button
                          onClick={() => act({ action: "remove", id: m.id })}
                        >
                          {t.remove}
                        </button>
                      </div>
                    ))}
                    {active && (
                      <div key={p.project_members.length}>
                        <p>{t.inviteHelp}</p>
                        {entry(
                          t.invite,
                          (email) => ({ action: "invite", id: p.id, email }),
                          "email",
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
            <div className="line">
              <button onClick={download}>{t.export}</button>
              {owner && (
                <>
                  {active && (
                    <button
                      onClick={() =>
                        confirm(t.confirm) &&
                        act({ action: "close", id: p.id, revision: p.revision })
                      }
                    >
                      {t.close}
                    </button>
                  )}
                  <button
                    className="danger"
                    onClick={() =>
                      confirm(t.confirm) &&
                      act({ action: "delete", id: p.id, revision: p.revision })
                    }
                  >
                    {t.delete}
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="line">
              <h2>{t.dashboard}</h2>
              <button
                className="primary"
                onClick={() => {
                  add(true);
                  say("");
                }}
              >
                <Plus size={17} />
                {t.new}
              </button>
            </div>
            <p>{t.intro}</p>
            {s.pending?.map((m) => (
              <section key={m.id}>
                {t.invitation} {m.email} · {stamp(m.expires_at, lang)}
                <button onClick={() => act({ action: "accept", id: m.id })}>
                  {t.accept}
                </button>
              </section>
            ))}
            <section>
              {!s.projects?.length && (
                <div className="empty">
                  <FolderOpen size={36} />
                  {t.empty}
                </div>
              )}
              {s.projects?.map((row) => (
                <button
                  className="project"
                  key={row.id}
                  onClick={() => {
                    pick(row.id);
                    say("");
                  }}
                >
                  <span>
                    {row.title}
                    <small>
                      {row.client_name} ·{" "}
                      {row.owner_id === s.user ? t.owner : t.team}
                    </small>
                  </span>
                  <span>
                    <small>
                      {row.status === "Draft"
                        ? statusText(lang, row.stage || "Draft")
                        : t.Closed}
                    </small>
                  </span>
                  <span>
                    {topics(row).length} {t.open}
                    <small>
                      {new Date(row.updated_at).toLocaleDateString(
                        locale[lang],
                      )}
                    </small>
                  </span>
                  <ArrowRight size={17} />
                </button>
              ))}
            </section>
            <details>
              <summary>
                {t.settings} · {s.email}
              </summary>
              <section>
                <div className="line">
                  <select
                    aria-label={t.choose}
                    value={lang}
                    onChange={(e) => language(e.target.value as Language)}
                  >
                    <Options />
                  </select>
                  <button
                    onClick={() => act({ action: "language", language: lang })}
                  >
                    {t.choose}
                  </button>
                </div>
                {s.secured ? (
                  <p>{t.secured}</p>
                ) : (
                  <button onClick={() => act({ action: "enroll" })}>
                    {t.setup}
                  </button>
                )}
                <small>{t.privacy}</small>
              </section>
            </details>
          </>
        )}
      </fieldset>
    </main>
  );
}
