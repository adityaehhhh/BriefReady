import { useState } from "react";
import type { Flow, Identity, Action } from "../flow";
import { stamp, type Language } from "../languages";
import { Summary } from "../Scope";
import { active, canAgree, status, type Terms } from "./state";
import words from "./words.json";
export function TermsForm({
  lang,
  enabled,
  seed,
}: {
  lang: Language;
  enabled?: boolean;
  seed?: Terms;
}) {
  const t = words[lang],
    [on, set] = useState(!!seed);
  return (
    <fieldset style={{ minWidth: 0, paddingBlock: 12 }}>
      <label>
        <input
          type="checkbox"
          disabled={!enabled}
          checked={on}
          onChange={(e) => set(e.target.checked)}
        />{" "}
        {t.title}
      </label>
      {!enabled && <small>{t.off}</small>}
      {on && (
        <>
          <label>
            {t.amount}
            <input
              required
              type="number"
              min="1"
              max="999999.99"
              step="0.01"
              name="units"
              defaultValue={seed && seed.units / 100}
            />
          </label>
          <label>
            {t.currency}
            <select name="currency" defaultValue={seed?.currency}>
              {["INR", "USD", "EUR", "GBP"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {(["developer", "covers", "refund"] as const).map((k) => (
            <label key={k}>
              {t[k]}
              <input
                required
                maxLength={400}
                name={k}
                defaultValue={seed?.[k]}
              />
            </label>
          ))}
        </>
      )}
    </fieldset>
  );
}
export function termsInput(d: FormData) {
  if (!d.has("units")) return;
  return {
    units: Math.round(Number(d.get("units")) * 100),
    currency: d.get("currency") as Terms["currency"],
    developer: String(d.get("developer")),
    covers: String(d.get("covers")),
    refund: String(d.get("refund")),
  };
}
type Result = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};
export async function launch(
  options: object,
  done: (action: Action) => void,
  fail: () => void,
) {
  const w = window as Window & {
    Razorpay?: new (options: object) => { open: () => void };
  };
  if (!w.Razorpay)
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => resolve();
      s.onerror = reject;
      document.head.appendChild(s);
    });
  if (!w.Razorpay) throw Error("checkout");
  new w.Razorpay({
    ...options,
    modal: { ondismiss: fail },
    handler: (r: Result) =>
      done({
        kind: "signature",
        payment: r.razorpay_payment_id,
        order: r.razorpay_order_id,
        signature: r.razorpay_signature,
      }),
  }).open();
}
export function PaymentPanel({
  f,
  id,
  lang,
  token,
  busy,
  send,
  paymentsEnabled,
}: {
  f: Flow;
  id: Identity;
  lang: Language;
  token?: string;
  busy: boolean;
  send: (a: Action) => Promise<boolean>;
  paymentsEnabled?: boolean;
}) {
  const t = words[lang],
    a = f.proposal?.advance,
    p = active(f);
  const [code, set] = useState(""),
    [sent, notify] = useState(false),
    [review, check] = useState(false);
  const changed =
    p &&
    (p.offer !== f.offer ||
      ["Change requested", "Sent", "Replied"].includes(f.stage));
  const agree = p && canAgree(f, p) && f.stage === "Payment pending",
    back = changed && p.captured && !p.refund;
  const pay =
    f.stage === "Payment pending" &&
    a &&
    !changed &&
    !p?.captured &&
    !p?.signed;
  function terms(v: Terms) {
    return (
      <div style={{ overflowWrap: "anywhere" }}>
        <strong>
          {v.currency} {(v.units / 100).toFixed(2)}
        </strong>
        {(["developer", "covers", "refund"] as const).map((k) => (
          <p key={k}>
            {t[k]} · {v[k]}
          </p>
        ))}
      </div>
    );
  }
  async function act(mode: "checkout" | "refund" | "agree") {
    if (await send({ kind: "pay", mode, code })) {
      set("");
      notify(false);
      check(false);
    }
  }
  if (!a && !f.payments?.length) return null;
  return (
    <section style={{ overflowWrap: "anywhere" }}>
      <h3>{t.title}</h3>
      {a && terms(a)}
      {changed && (
        <>
          <p role="alert">{t.changed}</p>
          <details>
            <summary>{t.before}</summary>
            <Summary id={id} lang={lang} scope={p.original} />
            {terms(p.terms)}
          </details>
        </>
      )}
      {!!token &&
        (pay || agree || back) &&
        (paymentsEnabled ? (
          <div>
            {(pay || agree) && (
              <label>
                <input
                  type="checkbox"
                  checked={review}
                  onChange={(e) => check(e.target.checked)}
                />{" "}
                {t.review}
              </label>
            )}
            <button
              disabled={busy}
              onClick={async () => {
                if (await send({ kind: "payCode" })) {
                  notify(true);
                  set("");
                }
              }}
            >
              {t.send}
            </button>
            {sent && (
              <>
                <label>
                  {t.code}
                  <input
                    value={code}
                    maxLength={6}
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    onChange={(e) => set(e.target.value)}
                  />
                </label>
                {pay && (
                  <button
                    className="primary"
                    disabled={!review || busy || code.length !== 6}
                    onClick={() => act("checkout")}
                  >
                    {t.checkout}
                  </button>
                )}
                {agree && (
                  <button
                    disabled={!review || busy || code.length !== 6}
                    onClick={() => act("agree")}
                  >
                    {t.agree}
                  </button>
                )}
                {back && (
                  <button
                    disabled={busy || code.length !== 6}
                    onClick={() => act("refund")}
                  >
                    {t.back}
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <p>{t.off}</p>
        ))}
      {!!f.payments?.length && (
        <>
          <h3>{t.history}</h3>
          {f.payments.map((item) => (
            <article key={item.order}>
              <strong>
                {t[status(item)]} · {item.terms.currency}{" "}
                {(item.terms.units / 100).toFixed(2)}
              </strong>
              <details>
                <summary>
                  {item.paidAt ? t.receipt : t.history} · {item.order}
                </summary>
                {terms(item.terms)}
                <p>
                  {item.captured} {item.refunded || item.refund}
                </p>
                {item.history.map((h, i) => (
                  <p key={i}>
                    {stamp(h.at, lang)} · {t[h.kind]}
                  </p>
                ))}
              </details>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
