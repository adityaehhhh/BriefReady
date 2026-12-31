import { it, expect, vi, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { advance, initial, type Identity, type Flow } from "../app/flow";
import {
  active,
  allowed,
  canAgree,
  record,
  status,
  sync,
  advanceTerms,
} from "../app/payments/state";
import { config, parseEvent, valid, order, refund } from "../app/payments/provider";
const id: Identity = {
  language: "English",
  title: "Shop",
  request: "A website.",
  name: "Ada",
};
const terms = {
  currency: "INR" as const,
  units: 50000,
  covers: "design",
  refund: "before approval",
  developer: "Studio",
};
const proposal = {
  kind: "propose" as const,
  amount: "INR 5000",
  terms: "test",
  deliverables: "homepage",
  exclusions: "hosting",
  advance: terms,
};
const approve = { kind: "approve" as const, ack: true, code: "123456" };
const create = () => {
  const f = advance(initial(), id, "owner", proposal);
  f.payments = [
    {
      offer: f.offer!,
      terms,
      order: "order_1",
      original: f.proposal!,
      created: "now",
      history: [],
    },
  ];
  return f;
};
function pay(f: Flow) {
  record(f, "order_1", { kind: "captured", id: "pay_1" });
  record(f, "order_1", { kind: "signed", id: "pay_1" });
}
it("uses a stable receipt for retries until a refund fails", async () => {
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_example");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "example");
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "hook");
  const f = create();
  pay(f);
  const p = active(f)!;
  const receipts: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    receipts.push(JSON.parse(String(init.body)).receipt);
    return Response.json({ id: "rfnd_1", payment_id: "pay_1", amount: terms.units });
  });
  try {
    await refund(p);
    await refund(p);
    p.refundFailed = "rfnd_1";
    await refund(p);
    expect(receipts).toEqual(["full-order_1", "full-order_1", "full-rfnd_1"]);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
for (const first of ["captured", "signed"] as const)
  it("requires both proofs, " + first + " first", () => {
    const f = create();
    record(f, "order_1", { kind: first, id: "pay_1" });
    expect(f.stage).toBe("Payment pending");
    expect(() => advance(f, id, "client", approve, true)).toThrow();
    pay(f);
    const before = JSON.stringify(f);
    pay(f);
    record(f, "order_1", { kind: "failed", id: "pay_2" });
    expect(JSON.stringify(f)).toBe(before);
    expect(advance(f, id, "client", approve, true).stage).toBe("Approved");
  });
it("rejects a different order or payment and ignores stale failures", () => {
  const f = create();
  expect(() => record(f, "wrong", { kind: "signed", id: "pay_1" })).toThrow();
  record(f, "order_1", { kind: "failed", id: "pay_0" });
  expect(status(active(f)!)).toBe("failed");
  record(f, "order_1", { kind: "captured", id: "pay_1" });
  expect(() => record(f, "order_1", { kind: "signed", id: "pay_2" })).toThrow();
  expect(allowed(f)).toBe(false);
});
it("changes are free, revised terms need consent and a different price cannot reuse funds", () => {
  const f = create();
  pay(f);
  const changed = advance(f, id, "client", {
    kind: "change",
    reason: "layout",
  });
  const revised = advance(changed, id, "owner", {
    ...proposal,
    deliverables: "new layout",
  });
  const p = active(revised)!;
  expect(allowed(revised)).toBe(false);
  expect(canAgree(revised, p)).toBe(true);
  p.offer = revised.offer!;
  sync(revised);
  expect(allowed(revised)).toBe(true);
  const higher = advance(changed, id, "owner", {
    ...proposal,
    advance: { ...terms, units: 70000 },
  });
  expect(canAgree(higher, active(higher)!)).toBe(false);
});
it("full refund relocks approval, handles failure and duplicate delivery", () => {
  const f = create();
  pay(f);
  for (const kind of [
    "refunding",
    "refundFailed",
    "refunded",
    "refunded",
    "captured",
  ] as const)
    record(f, "order_1", { kind, id: "pay_1", refund: "rfnd_1" });
  expect(status(f.payments![0])).toBe("refunded");
  expect(allowed(f)).toBe(false);
  expect(f.stage).toBe("Payment pending");
});
it("validates raw webhook bytes and discards payment instrument details", () => {
  const raw = Buffer.from(
    JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_1",
            order_id: "order_1",
            status: "captured",
            captured: true,
            amount: 50000,
            currency: "INR",
            card: { secret: "discard" },
          },
        },
      },
    }),
  );
  const sig = createHmac("sha256", "hook").update(raw).digest("hex");
  expect(JSON.stringify(parseEvent(raw, sig, "hook"))).not.toContain("discard");
  expect(() =>
    parseEvent(Buffer.concat([raw, Buffer.from(" ")]), sig, "hook"),
  ).toThrow();
  expect(valid("order_1|pay_1", sig, "key")).toBe(false);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("blocks live keys, invalid advances and inconsistent returned orders", async () => {
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_example");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "key");
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "hook");
  expect(config()).toBeUndefined();
  await expect(order(terms, "receipt")).rejects.toThrow();
  for (const units of [-1, 0, 100.1])
    expect(advanceTerms.safeParse({ ...terms, units }).success).toBe(false);
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_fixture");
  vi.stubGlobal("fetch", async () =>
    Response.json({
      id: "order_1",
      status: "created",
      amount: 1,
      currency: "INR",
    }),
  );
  await expect(order(terms, "receipt")).rejects.toThrow();
});
it("prioritizes a delayed capture from an older offer without charging twice", () => {
  const f = create();
  const changed = advance(f, id, "client", {
    kind: "change",
    reason: "rework",
  });
  const revised = advance(changed, id, "owner", {
    ...proposal,
    deliverables: "new layout",
  });
  revised.payments!.push({
    ...revised.payments![0],
    order: "order_2",
    offer: revised.offer!,
    history: [],
  });
  record(revised, "order_2", { kind: "signed", id: "pay_2" });
  record(revised, "order_2", { kind: "captured", id: "pay_2" });
  pay(revised);
  expect(active(revised)?.order).toBe("order_1");
  expect(canAgree(revised, active(revised)!)).toBe(false);
  expect(allowed(revised)).toBe(false);
  record(revised, "order_1", {
    kind: "refunded",
    id: "pay_1",
    refund: "rfnd_1",
  });
  expect(allowed(revised)).toBe(true);
});
