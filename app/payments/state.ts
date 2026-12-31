import type { Flow, Scope } from "../flow";
import { z } from "zod";
const text = z.string().trim().min(1).max(400);
export const advanceTerms = z.strictObject({
  units: z.number().int().min(100).max(99999999),
  currency: z.enum(["INR", "USD", "EUR", "GBP"]),
  developer: text,
  covers: text,
  refund: text,
});
export type Terms = z.infer<typeof advanceTerms>;
export type Payment = {
  order: string;
  terms: Terms;
  offer: number;
  original: Scope;
  created: string;
  signed?: string;
  captured?: string;
  failed?: boolean;
  paidAt?: string;
  refund?: string;
  refunded?: string;
  refundFailed?: string;
  used?: number;
  history: { kind: Status; at: string }[];
};
export type Status =
  | "pending"
  | "failed"
  | "paid"
  | "refunding"
  | "refunded"
  | "refundFailed"
  | "agreed";
export function status(p: Payment): Status {
  if (p.refunded) return "refunded";
  if (p.refundFailed) return "refundFailed";
  if (p.refund) return "refunding";
  if (p.captured && p.captured === p.signed) return "paid";
  return p.failed && !p.captured && !p.signed ? "failed" : "pending";
}
export function log(p: Payment, kind: Status = status(p)) {
  if (p.history.at(-1)?.kind !== kind)
    p.history.push({ kind, at: new Date().toISOString() });
}
export function active(f: Flow) {
  const outstanding = f.payments?.filter((p) => !p.used && !p.refunded);
  return (
    outstanding?.find((p) => p.offer !== f.offer && !!p.captured) ??
    outstanding?.find((p) => p.offer !== f.offer && !!p.signed) ??
    outstanding?.findLast((p) => p.offer === f.offer)
  );
}
export function allowed(f: Flow) {
  const p = active(f);
  if (!p) return !f.proposal?.advance;
  return p.offer === f.offer && status(p) === "paid" && !!f.proposal?.advance;
}
export function canAgree(f: Flow, p: Payment) {
  const t = f.proposal?.advance;
  return (
    !f.payments?.some(
      (x) =>
        x !== p &&
        !x.used &&
        !x.refunded &&
        x.offer === f.offer &&
        (x.captured || x.signed),
    ) &&
    !p.used &&
    p.offer !== f.offer &&
    !!t &&
    p.terms.currency === t.currency &&
    p.terms.units === t.units &&
    status(p) === "paid"
  );
}
export function sync(f: Flow) {
  if (["Payment pending", "Ready to approve"].includes(f.stage))
    f.stage = allowed(f) ? "Ready to approve" : "Payment pending";
}
export function record(
  f: Flow,
  order: string,
  event: {
    kind:
      | "signed"
      | "captured"
      | "failed"
      | "refunded"
      | "refundFailed"
      | "refunding";
    id: string;
    refund?: string;
  },
) {
  const p = f.payments?.find((x) => x.order === order);
  if (!p) throw Error("order");
  const { kind, id, refund } = event;
  if (
    p.refunded ||
    (kind === "captured" && p.captured === id) ||
    (kind === "signed" && p.signed === id) ||
    (kind === "failed" && (p.captured || p.signed || p.failed))
  )
    return;
  if (kind === "failed") {
    if (!p.captured && !p.signed) p.failed = true;
  } else if (kind === "signed" || kind === "captured") {
    if (p[kind] && p[kind] !== id) throw Error("payment mismatch");
    if (kind === "captured" && p.signed !== id) delete p.signed;
    if (kind === "signed" && p.captured && p.captured !== id)
      throw Error("capture mismatch");
    p[kind] = id;
    if (status(p) === "paid") p.paidAt ??= new Date().toISOString();
  } else {
    if (p.captured !== id || !refund) throw Error("refund mismatch");
    if (kind === "refunded") {
      p.refunded = refund;
      delete p.refundFailed;
    } else if (kind === "refundFailed") {
      if (!p.refund || p.refund === refund) {
        p.refundFailed = refund;
        delete p.refund;
      }
    } else if (!p.refundFailed || p.refundFailed !== refund) {
      p.refund = refund;
      delete p.refundFailed;
    }
  }
  log(p);
  sync(f);
}
