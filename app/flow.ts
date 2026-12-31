import {
  advanceTerms,
  allowed,
  active,
  sync,
  type Terms,
  type Payment,
} from "./payments/state";
import { z } from "zod";
import { unknown } from "./linguistics";
import { analyze, vague } from "./core";
import { copyFor, labels } from "./i18n";
import { digits, languages } from "./languages";
import type { Language } from "./workspace";

export { copyFor } from "./i18n";
export const priority = [12, 0, 2, 3, 6, 14, 13, 7, 4, 8, 9, 10, 11, 1, 5];
export type Identity = {
  title: string;
  name: string;
  language: Language;
  request: string;
};
export type Stage =
  | "Draft"
  | "Sent"
  | "Replied"
  | "Payment pending"
  | "Ready to approve"
  | "Approved"
  | "Change requested";
export type Answer = {
  text: string;
  option: string;
  person: string;
  at: string;
  source: "client" | "pasted";
  status: "draft" | "submitted" | "accepted" | "rejected";
  reason?: string;
};
export type Question = {
  category: number;
  text: string;
  quote: string;
  options: string[];
  answer?: Answer;
  picture?: { id: string; n: number };
  previous: Answer[];
};
export type Round = { at: string; questions: Question[] };
export type Scope = {
  advance?: Terms;
  translation?: { target: Language; values: string[] };
  facts: { category: number; text: string; source: string }[];
  open: number[];
  deliverables: string;
  exclusions: string;
  amount: string;
  terms: string;
};
export type Version = {
  confirmedText?: "original";
  interfaceLanguage?: Language;
  scope: Scope;
  at: string;
  person: string;
  ack: boolean;
};
export const needsAck = (s: Scope) =>
  !!s.open.length || !s.deliverables || !s.exclusions || !s.amount || !s.terms;
export type Flow = {
  payments?: Payment[];
  offer?: number;
  stage: Stage;
  revision: number;
  rounds: Round[];
  versions: Version[];
  proposal?: Scope;
  events: { at: string; kind: string; detail: string }[];
  renew?: boolean;
  expires?: number;
};
export const initial = (): Flow => ({
  stage: "Draft",
  revision: 0,
  rounds: [],
  versions: [],
  events: [],
});
const text = z.string().trim().min(1).max(1500);
const index = z.number().int().min(0).max(4);
export const action = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("read") }),
  z.object({ kind: z.literal("link") }),
  z.object({ kind: z.literal("revoke") }),
  z.object({ kind: z.literal("renew") }),
  z.object({
    kind: z.literal("round"),
    picture: z
      .strictObject({
        id: z.uuid(),
        n: z.number().int().min(1).max(10),
        note: z.string().min(1).max(400),
        text: z.string().trim().min(1).max(500),
      })
      .optional(),
    categories: z.array(z.number().int().min(0).max(14)).min(1).max(5),
  }),
  z.object({
    kind: z.literal("draft"),
    index,
    option: z.enum(["A", "B", "other", "unknown", ""]),
    text: z.string().max(1500),
  }),
  z.object({ kind: z.literal("submit"), index }),
  z.object({ kind: z.literal("paste"), index, text }),
  z.object({ kind: z.literal("accept"), index }),
  z.object({ kind: z.literal("reject"), index, reason: text }),
  z.object({
    kind: z.literal("propose"),
    advance: advanceTerms.optional(),
    deliverables: z.string().trim().max(1500),
    exclusions: z.string().trim().max(1500),
    terms: z.string().trim().max(1500),
    amount: z.string().trim().max(120),
  }),
  z.object({ kind: z.literal("change"), reason: text }),
  z.object({ kind: z.literal("code") }),
  z.object({ kind: z.literal("payCode") }),
  z.object({
    kind: z.literal("pay"),
    mode: z.enum(["checkout", "refund", "agree"]),
    code: z
      .string()
      .transform(digits)
      .pipe(z.string().regex(/^\d{6}$/)),
  }),
  z.object({
    kind: z.literal("signature"),
    order: z.string().regex(/^order_[A-Za-z0-9]+$/),
    payment: z.string().regex(/^pay_[A-Za-z0-9]+$/),
    signature: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.object({ kind: z.literal("translate"), consent: z.literal(true) }),
  z.object({
    kind: z.literal("approve"),
    language: z.enum(languages).optional(),
    code: z
      .string()
      .transform(digits)
      .pipe(z.string().regex(/^\d{6}$/)),
    ack: z.boolean(),
  }),
]);
export type Action = z.infer<typeof action>;
export type Role = "owner" | "client";
export function uncertain(a: Answer, c: number) {
  return (
    a.option === "unknown" ||
    unknown.test(a.text.normalize("NFC")) ||
    !a.text.trim() ||
    /don.t know|do not know|not sure|unsure|unknown|undecided|pata nahi|पता नहीं|no idea|not decided|maybe|\?|tbd|to be confirmed/i.test(
      a.text,
    ) ||
    (!["A", "B"].includes(a.option) && !!a.text.match(vague)) ||
    (c === 6 && !/\d{4}/.test(digits(a.text)))
  );
}
export function scope(id: Identity, f: Flow) {
  const items = analyze(id.request).items;
  const open = new Set(
    items.filter((i) => i.status !== "confirmed").map((i) => i.category),
  );
  let facts = items
    .filter((i) => i.status === "confirmed")
    .map((i) => ({
      category: i.category,
      text: i.quote,
      source: "#" + i.line,
    }));
  f.rounds.forEach((round, n) =>
    round.questions.forEach((q) => {
      const a = q.answer;
      if (a?.status !== "accepted") return;
      facts = facts.filter((x) => x.category !== q.category);
      if (uncertain(a, q.category)) {
        open.add(q.category);
        return;
      }
      open.delete(q.category);
      facts.push({
        category: q.category,
        text: a.text,
        source:
          "R" +
          (n + 1) +
          " · " +
          q.text +
          (["A", "B"].includes(a.option) ? " · " + a.option : "") +
          " · " +
          a.person +
          " · " +
          a.at,
      });
    }),
  );
  return { facts, open: priority.filter((c) => open.has(c)) };
}
export function question(id: Identity, c: number): Question {
  const t = copyFor(id.language);
  const quote =
    analyze(id.request).items.find(
      (i) => i.category === c && i.status === "unclear",
    )?.quote || "";
  const tr = labels(id.language);
  const h = id.language === "Hinglish";
  const pairs: Record<number, string[]> = {
    5: h
      ? [
          "Maujooda template aur brand colours",
          "Custom design aur nayi visual identity",
        ]
      : [
          "Use an existing template and brand colours",
          "Create custom layouts and a new visual identity",
        ],
    6: h
      ? ["Pehle sirf preview chahiye", "Poora public launch chahiye"]
      : [
          "The first milestone is a private preview",
          "The first milestone is a complete public launch",
        ],
    3: h
      ? [
          "Sirf ek basic user flow",
          "Roles aur automation ke saath poora workflow",
        ]
      : ["One manual user flow", "Multiple roles and automated workflows"],
    7: h
      ? ["Ek baar ki build cost", "Build aur ongoing support dono"]
      : ["One-time build cost only", "Build and ongoing support together"],
    2: h
      ? ["Ek scrolling page", "Alag pages aur navigation"]
      : ["One scrolling page", "Separate pages with navigation"],
  };
  const options =
    quote && quote.match(vague)
      ? pairs[c] ||
        (h
          ? [
              "Sirf pehli release ka minimum scope",
              "Sabhi use cases ke saath poora scope",
            ]
          : [
              "Minimum scope for the first release",
              "Full scope covering all use cases",
            ])
      : [];
  return {
    category: c,
    quote,
    text: t.questions[c],
    options: h ? options : options.map((v) => tr(v, v)),
    previous: [],
  };
}
export function ready(f: Flow) {
  return (
    !f.rounds.length ||
    f.rounds.at(-1)!.questions.every((q) => q.answer?.status === "accepted")
  );
}
export function advance(
  original: Flow,
  id: Identity,
  role: Role,
  input: Action,
  verified = false,
  now = Date.now(),
) {
  const a = action.parse(input),
    f = structuredClone(original),
    at = new Date(now).toISOString();
  function check(condition: unknown): asserts condition {
    if (!condition) throw Error("invalid");
  }
  const owner = role === "owner";
  const last = f.rounds.at(-1);
  const q = "index" in a ? last?.questions[a.index] : undefined;
  const event = (detail = "") => f.events.push({ kind: a.kind, at, detail });
  switch (a.kind) {
    case "link":
      check(owner);
      f.expires = now + 7 * 86400000;
      f.renew = false;
      event();
      break;
    case "revoke":
      check(owner);
      delete f.expires;
      event();
      break;
    case "renew":
      check(!owner && f.expires && f.expires <= now && !f.renew);
      f.renew = true;
      event();
      break;
    case "round": {
      check(
        owner &&
          ready(f) &&
          ["Draft", "Change requested", "Replied"].includes(f.stage),
      );
      const cats = priority.filter((c) => a.categories.includes(c));
      check(cats.length === a.categories.length);
      const questions = cats.map((c) => question(id, c));
      if (a.picture) {
        check(questions.length === 1);
        const { id: ref, n, note, text } = a.picture;
        questions[0] = {
          category: cats[0],
          text,
          quote: note,
          options: [],
          previous: [],
          picture: { id: ref, n },
        };
      }
      f.rounds.push({ at, questions });
      f.stage = "Sent";
      event(String(f.rounds.length));
      break;
    }
    case "draft":
    case "paste": {
      check(
        q &&
          ["Sent", "Replied"].includes(f.stage) &&
          q.answer?.status !== "accepted",
      );
      check(
        a.kind === "paste"
          ? owner && !q.answer?.status.match(/submitted|draft/)
          : !owner,
      );
      const option = a.kind === "draft" ? a.option : "";
      if (option === "A" || option === "B") check(q.options.length === 2);
      const value =
        option === "A"
          ? q.options[0]
          : option === "B"
            ? q.options[1]
            : option === "unknown"
              ? labels(id.language)("I don't know", "Mujhe pata nahi")
              : a.text;
      if (q.answer && q.answer.status !== "draft") q.previous.push(q.answer);
      q.answer = {
        option,
        text: value,
        at,
        source: owner ? "pasted" : "client",
        person: owner ? labels(id.language)("Developer", "Developer") : id.name,
        status: owner ? "submitted" : "draft",
      };
      if (owner) event(q.text);
      break;
    }
    case "submit":
      check(
        !owner &&
          q?.answer?.status === "draft" &&
          q.answer.text.trim() &&
          (!q.options.length || q.answer.option),
      );
      q.answer.status = "submitted";
      q.answer.at = at;
      event(q.text);
      break;
    case "accept":
    case "reject": {
      check(owner && q?.answer?.status === "submitted");
      q.answer.status = a.kind === "accept" ? "accepted" : "rejected";
      if (a.kind === "reject") q.answer.reason = a.reason;
      event(q.text + (a.kind === "reject" ? " — " + a.reason : ""));
      break;
    }
    case "propose": {
      check(
        owner &&
          ready(f) &&
          ["Draft", "Replied", "Change requested"].includes(f.stage),
      );
      const { kind, ...fields } = a;
      f.proposal = { ...scope(id, f), ...fields };
      check(
        !f.versions.length ||
          JSON.stringify(f.proposal) !==
            JSON.stringify(f.versions.at(-1)?.scope),
      );
      f.offer = f.revision + 1;
      f.stage = "Ready to approve";
      sync(f);
      event();
      break;
    }
    case "change":
      check(
        f.stage === "Payment pending" ||
          f.stage === "Approved" ||
          f.stage === "Ready to approve",
      );
      f.stage = "Change requested";
      event(
        (owner ? labels(id.language)("Developer", "Developer") : id.name) +
          " · " +
          a.reason,
      );
      break;
    case "approve":
      check(
        !owner &&
          verified &&
          allowed(f) &&
          f.proposal &&
          f.stage === "Ready to approve" &&
          (!needsAck(f.proposal) || a.ack),
      );
      f.versions.push({
        scope: structuredClone(f.proposal),
        person: id.name,
        at,
        ack: a.ack,
        confirmedText: "original",
        interfaceLanguage: a.language ?? id.language,
      });
      const paid = active(f);
      if (paid) paid.used = f.versions.length;
      f.stage = "Approved";
      event(id.name);
      break;
    default:
      throw Error("invalid");
  }
  if (
    last &&
    ["draft", "submit", "paste", "accept", "reject"].includes(a.kind)
  ) {
    f.stage =
      last.questions.some((q) => q.answer?.status === "submitted") || ready(f)
        ? "Replied"
        : "Sent";
  }
  f.revision++;
  return f;
}
