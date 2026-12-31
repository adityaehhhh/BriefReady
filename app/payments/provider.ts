import { createHmac, timingSafeEqual } from "node:crypto";
import type { Terms, Payment } from "./state";
export function config() {
  const {
    RAZORPAY_KEY_ID: id,
    RAZORPAY_KEY_SECRET: key,
    RAZORPAY_WEBHOOK_SECRET: webhook,
  } = process.env;
  if (
    id &&
    /^rzp_test_[A-Za-z0-9]+$/.test(id) &&
    key &&
    webhook &&
    key !== webhook
  )
    return { id, key, webhook };
}
export function valid(body: string | Buffer, sig: string, secret: string) {
  if (!/^[a-f0-9]{64}$/.test(sig)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(body).digest(),
    Buffer.from(sig, "hex"),
  );
}
async function post(path: string, data: object) {
  const c = config();
  if (!c) throw Error("disabled");
  const res = await fetch("https://api.razorpay.com/v1/" + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Content-Type": "application/json",
      Authorization:
        "Basic " + Buffer.from(c.id + ":" + c.key).toString("base64"),
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw Error("gateway");
  return res.json();
}
export async function order(t: Terms, receipt: string) {
  const r = await post("orders", {
    amount: t.units,
    currency: t.currency,
    receipt,
  });
  if (
    !/^order_[A-Za-z0-9]+$/.test(r.id) ||
    r.amount !== t.units ||
    r.currency !== t.currency ||
    r.status !== "created"
  )
    throw Error("order");
  return r.id as string;
}
export async function refund(p: Payment) {
  if (!p.captured) throw Error("unpaid");
  const r = await post(
    "payments/" + p.captured + "/refund",
    {
      amount: p.terms.units,
      speed: "normal",
      // Razorpay deduplicates matching receipts on the same payment.
      receipt: "full-" + (p.refundFailed || p.order),
    },
  );
  if (
    !/^rfnd_[A-Za-z0-9]+$/.test(r.id) ||
    r.payment_id !== p.captured ||
    r.amount !== p.terms.units
  )
    throw Error("refund");
  return r.id as string;
}
export function parseEvent(raw: Buffer, sig: string, secret: string) {
  if (!valid(raw, sig, secret)) throw Error("signature");
  const { event, payload } = JSON.parse(raw.toString("utf8"));
  if (
    ![
      "payment.captured",
      "payment.failed",
      "refund.processed",
      "refund.failed",
      "refund.created",
    ].includes(event)
  )
    return null;
  const isRefund = event.startsWith("refund.");
  const e = isRefund ? payload.refund.entity : payload.payment.entity;
  const kind =
    event === "payment.captured"
      ? "captured"
      : event === "payment.failed"
        ? "failed"
        : event === "refund.processed"
          ? "refunded"
          : event === "refund.failed"
            ? "refundFailed"
            : "refunding";
  const id = isRefund ? e.payment_id : e.id;
  if (
    !/^pay_[A-Za-z0-9]+$/.test(id) ||
    !Number.isSafeInteger(e.amount) ||
    typeof e.currency !== "string" ||
    (isRefund
      ? !/^rfnd_[A-Za-z0-9]+$/.test(e.id)
      : !/^order_[A-Za-z0-9]+$/.test(e.order_id)) ||
    (kind === "captured" && (e.status !== "captured" || !e.captured)) ||
    (kind === "refunded" && e.status !== "processed")
  )
    throw Error("event");
  return {
    lookup: isRefund ? id : (e.order_id as string),
    isRefund,
    units: e.amount,
    currency: e.currency,
    event: { kind, id, refund: isRefund ? e.id : undefined } as Parameters<
      typeof import("./state").record
    >[2],
  };
}
