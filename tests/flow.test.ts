import { it, expect } from "vitest";
import {
  advance,
  initial,
  scope,
  action,
  type Flow,
  type Identity,
  type Action,
} from "../app/flow";
const id: Identity = {
  name: "Ada",
  language: "English",
  title: "Bread",
  request: "Build a website. Make the design modern. Launch next week.",
};
const dev = (f: Flow, a: Action) => advance(f, id, "owner", a);
const client = (f: Flow, a: Action) => advance(f, id, "client", a);
const first = () => dev(initial(), { kind: "round", categories: [5] });
const draft = (f: Flow) =>
  client(f, { kind: "draft", option: "B", text: "fake", index: 0 });
const submit = (f: Flow) => client(f, { kind: "submit", index: 0 });
const accept = (f: Flow) => dev(f, { kind: "accept", index: 0 });
const propose = {
  kind: "propose",
  deliverables: "One site",
  exclusions: "Hosting",
  amount: "INR 15000",
  terms: "Due on delivery",
} as const;
const approve = { kind: "approve", code: "123456", ack: true } as const;
it("limits rounds, prioritizes blockers and never preselects", () => {
  expect(
    action.safeParse({ kind: "round", categories: [1, 2, 3, 4, 5, 6] }).success,
  ).toBe(false);
  expect(() => dev(initial(), { kind: "round", categories: [1, 1] })).toThrow();
  const r = dev(initial(), { kind: "round", categories: [5, 0, 7] }).rounds[0];
  expect(r.questions.map((q) => q.category)).toEqual([0, 7, 5]);
  expect(r.questions[2].options.length).toBe(2);
  expect(r.questions[2].answer).toBeUndefined();
});
it("retains the original question, full sentence and selected option, person and timestamp", () => {
  const f = accept(submit(draft(first())));
  const q = f.rounds[0].questions[0];
  expect(q.quote).toBe("Make the design modern.");
  expect(q.answer?.text).toBe(q.options[1]);
  expect(q.answer?.at).toBeTruthy();
  expect(q.answer?.person).toBe("Ada");
  expect(scope(id, f).open).not.toContain(5);
  expect(() => draft(f)).toThrow();
});
it("does not take silence, an unsent draft or an unknown answer as consent", () => {
  expect(() => dev(first(), propose)).toThrow();
  expect(() => accept(draft(first()))).toThrow();
  const f = accept(
    submit(
      client(first(), { kind: "draft", index: 0, option: "unknown", text: "" }),
    ),
  );
  expect(scope(id, f).open).toContain(5);
  expect(scope(id, f).facts.some((x) => x.category === 5)).toBe(false);
});
it("retains rejected answers and reasons across edits", () => {
  const f = dev(submit(draft(first())), {
    kind: "reject",
    index: 0,
    reason: "Which brand?",
  });
  expect(f.stage).toBe("Sent");
  expect(draft(f).rounds[0].questions[0].previous[0].reason).toBe(
    "Which brand?",
  );
});
it("requires an approver, fresh verification and acknowledgement", () => {
  const p = dev(initial(), propose);
  expect(() => dev(p, approve)).toThrow();
  expect(() => client(p, approve)).toThrow();
  expect(() =>
    advance(p, id, "client", { ...approve, ack: false }, true),
  ).toThrow();
  expect(() => client(p, propose)).toThrow();
});
it("locks old versions and requires explicit changes and a new confirmation", () => {
  const f = advance(dev(initial(), propose), id, "client", approve, true);
  expect(() => dev(f, propose)).toThrow();
  const changed = client(f, { kind: "change", reason: "More pages" });
  expect(() => dev(changed, propose)).toThrow();
  const v2 = advance(
    dev(changed, { ...propose, amount: "INR 18000" }),
    id,
    "client",
    approve,
    true,
  );
  expect(v2.versions.map((v) => v.scope.amount)).toEqual([
    "INR 15000",
    "INR 18000",
  ]);
});
it("allows a renewal request only after expiry", () => {
  const f = dev(initial(), { kind: "link" });
  expect(() => client(f, { kind: "renew" })).toThrow();
  expect(
    advance(f, id, "client", { kind: "renew" }, false, f.expires! + 1).renew,
  ).toBe(true);
});
