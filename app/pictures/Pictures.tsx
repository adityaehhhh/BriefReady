import { useState, useEffect } from "react";
import { ImagePlus } from "lucide-react";
import words from "./words.json";
import { copyFor, priority, type Action, type Flow } from "../flow";
import type { Language } from "../languages";
import "./pictures.css";
type Pin = { x: number; y: number; note: string };
type Photo = {
  id: string;
  src: string;
  round_no: number;
  annotations: (Pin & { n: number })[];
};
export function Pictures({
  id,
  token,
  f,
  lang,
  send,
  can,
}: {
  id?: string;
  token?: string;
  f: Flow;
  lang: Language;
  send: (a: Action) => Promise<boolean>;
  can?: boolean;
}) {
  const t = words[lang],
    round = f.rounds.length;
  const [items, setItems] = useState<Photo[]>(),
    [session, ticket] = useState(""),
    [sent, setSent] = useState(false),
    [code, setCode] = useState(""),
    [busy, work] = useState(false),
    [error, fail] = useState(""),
    [file, pick] = useState<File>(),
    [src, preview] = useState(""),
    [pins, mark] = useState<Pin[]>([]),
    [draft, edit] = useState<{
      id: string;
      n: number;
      note: string;
      text: string;
    }>(),
    [category, choose] = useState(5);
  const left = 5 - (items || []).filter((a) => a.round_no === round).length,
    total = 20 - (items?.length || 0);
  useEffect(() => {
    if (!file) {
      preview("");
      return;
    }
    const u = URL.createObjectURL(file);
    preview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => {
    pick(undefined);
    mark([]);
    edit(undefined);
    setItems(undefined);
  }, [round]);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      ticket("");
      setItems(undefined);
      setSent(false);
    }, 1800000);
    return () => clearTimeout(timer);
  }, [session]);
  async function request(action: string) {
    work(true);
    fail("");
    try {
      const auth = id ? { id } : { token };
      async function call(data: object, image?: File) {
        const form = new FormData();
        if (image) {
          form.set("data", JSON.stringify(data));
          form.set("image", image);
        }
        const res = await fetch("/api/pictures", {
          method: "POST",
          headers: image ? {} : { "Content-Type": "application/json" },
          body: image ? form : JSON.stringify(data),
        });
        if (!res.ok) {
          if (res.status === 401) {
            ticket("");
            setItems(undefined);
          }
          throw Error(String(res.status));
        }
        return res.json();
      }
      if (action === "code") {
        await call({ ...auth, action });
        setSent(true);
        setCode("");
        ticket("");
        setItems(undefined);
        return;
      }
      let key = session;
      if (action === "verify") {
        key = (await call({ ...auth, action, code })).session;
        ticket(key);
        setCode("");
        action = "list";
      }
      const uploading = action === "upload";
      const data = await call(
        {
          ...auth,
          action,
          session: key || undefined,
          ...(uploading ? { pins, round } : {}),
        },
        uploading ? file : undefined,
      );
      setItems(data.items);
      if (uploading) {
        pick(undefined);
        mark([]);
      }
    } catch (e) {
      const status = (e as Error).message;
      fail(
        status === "409"
          ? t.limit
          : ["415", "413"].includes(status)
            ? t.invalid
            : t.error,
      );
    } finally {
      work(false);
    }
  }
  function dots(list: Pin[]) {
    return list.map((p, i) => (
      <span
        className="picdot"
        key={i}
        style={{ left: p.x + "%", top: p.y + "%" }}
      >
        {i + 1}
      </span>
    ));
  }
  if (!round || (!id && !token)) return null;
  return (
    <details
      className="pictures"
      onToggle={(e) => {
        if (e.currentTarget.open && (id || session) && !busy)
          void request("list");
      }}
    >
      <summary>
        <ImagePlus size={18} /> {t.title}
      </summary>
      {token && !session && (
        <>
          <button disabled={busy} onClick={() => request("code")}>
            {t.email}
          </button>
          {sent && (
            <>
              <p>{t.sent}</p>
              <label>
                {t.code}
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <button
                disabled={busy || code.length !== 6}
                onClick={() => request("verify")}
              >
                {t.verify}
              </button>
            </>
          )}
        </>
      )}
      {(id || session) && (
        <button disabled={busy} onClick={() => request("list")}>
          {t.load}
        </button>
      )}
      {busy && <p role="status">{t.busy}</p>}
      {error && <p role="alert">{error}</p>}
      {items && (
        <>
          <p role="status">
            {t.left} · {t.round} {left}/5 · {t.project} {total}/20
          </p>
          {token &&
            left > 0 &&
            total > 0 &&
            ["Sent", "Replied"].includes(f.stage) && (
              <fieldset disabled={busy}>
                <legend>{t.file} · JPG / PNG / WebP · 5 MB</legend>
                <input
                  key={items.length}
                  aria-label={t.file}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const v = e.target.files?.[0];
                    mark([]);
                    fail("");
                    pick(undefined);
                    if (
                      v &&
                      (!["image/jpeg", "image/png", "image/webp"].includes(
                        v.type,
                      ) ||
                        v.size > 5000000)
                    ) {
                      fail(t.invalid);
                      return;
                    }
                    pick(v);
                  }}
                />
                {src && file && (
                  <>
                    <p>{t.hint}</p>
                    <button
                      className="picframe"
                      aria-label={t.pins}
                      onClick={(e) => {
                        if (pins.length >= 10) return;
                        const b = e.currentTarget.getBoundingClientRect();
                        mark([
                          ...pins,
                          {
                            x: e.detail
                              ? (100 * (e.clientX - b.left)) / b.width
                              : 50,
                            y: e.detail
                              ? (100 * (e.clientY - b.top)) / b.height
                              : 50,
                            note: "",
                          },
                        ]);
                      }}
                      onKeyDown={(e) => {
                        if (!pins.length || !e.key.startsWith("Arrow")) return;
                        e.preventDefault();
                        const clamp = (x: number) =>
                          Math.min(100, Math.max(0, x));
                        mark(
                          pins.map((p, i) =>
                            i !== pins.length - 1
                              ? p
                              : {
                                  ...p,
                                  x: clamp(
                                    p.x +
                                      (e.key === "ArrowLeft"
                                        ? -1
                                        : e.key === "ArrowRight"
                                          ? 1
                                          : 0),
                                  ),
                                  y: clamp(
                                    p.y +
                                      (e.key === "ArrowUp"
                                        ? -1
                                        : e.key === "ArrowDown"
                                          ? 1
                                          : 0),
                                  ),
                                },
                          ),
                        );
                      }}
                    >
                      <img
                        alt={t.file}
                        src={src}
                        onError={() => {
                          pick(undefined);
                          fail(t.invalid);
                        }}
                      />
                      {dots(pins)}
                    </button>
                    <small>
                      {t.pins} · {t.left} {10 - pins.length}/10
                    </small>
                    {pins.map((p, i) => (
                      <div className="picnote" key={i}>
                        <label>
                          #{i + 1}
                          <input
                            maxLength={400}
                            value={p.note}
                            onChange={(e) =>
                              mark(
                                pins.map((a, j) =>
                                  i === j ? { ...a, note: e.target.value } : a,
                                ),
                              )
                            }
                          />
                        </label>
                        <button
                          onClick={() => mark(pins.filter((_, j) => j !== i))}
                        >
                          {t.remove}
                        </button>
                      </div>
                    ))}
                    <button
                      className="primary"
                      disabled={pins.some((p) => !p.note.trim())}
                      onClick={() => request("upload")}
                    >
                      {t.upload}
                    </button>
                  </>
                )}
              </fieldset>
            )}
          {!items.length && <p>{t.empty}</p>}
          {items.map((a, i) => {
            const notes = [...a.annotations].sort((a, b) => a.n - b.n);
            return (
              <article key={a.id}>
                <b>
                  {t.round} {a.round_no} · {t.title} {i + 1}
                </b>
                {f.rounds
                  .at(-1)
                  ?.questions.filter((q) => q.picture?.id === a.id)
                  .map((q) => (
                    <p key={q.category}>
                      #{q.picture?.n} · {q.text}
                    </p>
                  ))}
                <div className="picframe">
                  <img
                    alt={t.title + " " + (i + 1)}
                    src={a.src}
                    onError={() => fail(t.load)}
                  />
                  {dots(notes)}
                </div>
                {notes.map((p) => (
                  <div key={p.n}>
                    <p>
                      <strong>#{p.n}</strong> {p.note}
                    </p>
                    {id &&
                      (can ? (
                        <button
                          onClick={() =>
                            edit({
                              id: a.id,
                              n: p.n,
                              note: p.note,
                              text: p.note + "?",
                            })
                          }
                        >
                          {t.draft}
                        </button>
                      ) : (
                        <small>{t.wait}</small>
                      ))}
                    {draft?.id === a.id && draft.n === p.n && (
                      <fieldset>
                        <select
                          aria-label={t.draft}
                          value={category}
                          onChange={(e) => choose(Number(e.target.value))}
                        >
                          {priority.map((j) => (
                            <option key={j} value={j}>
                              {copyFor(lang).cats[j]}
                            </option>
                          ))}
                        </select>
                        <label>
                          {t.draft}
                          <textarea
                            maxLength={500}
                            value={draft.text}
                            onChange={(e) =>
                              edit({ ...draft, text: e.target.value })
                            }
                          />
                        </label>
                        <button
                          disabled={!draft.text.trim() || busy || !can}
                          className="primary"
                          onClick={async () => {
                            work(true);
                            try {
                              if (
                                await send({
                                  kind: "round",
                                  categories: [category],
                                  picture: draft,
                                })
                              )
                                edit(undefined);
                            } finally {
                              work(false);
                            }
                          }}
                        >
                          {t.open}
                        </button>
                      </fieldset>
                    )}
                  </div>
                ))}
              </article>
            );
          })}
        </>
      )}
    </details>
  );
}
