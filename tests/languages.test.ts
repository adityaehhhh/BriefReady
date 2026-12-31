import { it, expect } from "vitest";
import { analyze, split, mask } from "../app/core";
import { detect } from "../app/linguistics";
import { languages, digits } from "../app/languages";
import { registry, accounts, labels } from "../app/i18n";
import { question, advance, initial, scope } from "../app/flow";
import { command } from "../app/workspace";
const negatives = [
  "No login.",
  "Login nahi chahiye.",
  "लॉगिन नहीं चाहिए।",
  "লগইন চাই না।",
  "લોગિન નથી જોઈતું.",
  "உள்நுழைவு வேண்டாம்.",
  "లాగిన్ వద్దు.",
  "ログインは不要です。",
];
for (const [n, l] of languages.entries()) {
  const t = registry[l];
  it(
    l +
      " recognizes the example, open deadline, design and budget with original quotes",
    () => {
      const { items, lines } = analyze(t.example);
      expect(lines).toHaveLength(6);
      expect(
        items.some((i) => i.category === 7 && i.status === "confirmed"),
      ).toBe(true);
      expect(
        items.some((i) => i.category === 6 && i.status === "unclear"),
      ).toBe(true);
      expect(
        items.some((i) => i.category === 5 && i.status === "unclear"),
      ).toBe(true);
      expect(
        items.some((i) => i.category === 12 && i.status === "confirmed"),
      ).toBe(true);
      for (const item of items)
        if (item.line) expect(item.quote).toBe(lines[item.line - 1]);
      expect(detect(lines[0])).toBe(l);
    },
  );
  it(l + " preserves negation and avoids confirming unknown answers", () => {
    expect(
      analyze(negatives[n]).items.some(
        (i) => i.category === 3 && i.neg && i.status === "unclear",
      ),
    ).toBe(true);
    const id = { title: "x", language: l, request: t.example, name: "X" };
    expect(question(id, 5).options.length).toBe(2);
    const r = advance(initial(), id, "owner", {
      kind: "round",
      categories: [5],
    });
    const draft = advance(r, id, "client", {
      kind: "draft",
      index: 0,
      option: "unknown",
      text: "",
    });
    expect(draft.rounds[0].questions[0].answer?.text).toBe(
      labels(l)("I don't know", "Mujhe pata nahi"),
    );
    const reply = advance(draft, id, "client", { kind: "submit", index: 0 });
    expect(
      scope(id, advance(reply, id, "owner", { kind: "accept", index: 0 })).open,
    ).toContain(5);
  });
  it(
    l +
      " has a complete catalog, localized templates and valid account preferences",
    () => {
      expect(t.questions).toHaveLength(15);
      expect(t.cats).toHaveLength(15);
      expect(Object.keys(accounts[l])).toEqual(Object.keys(accounts.English));
      expect(
        command.safeParse({ action: "language", language: l }).success,
      ).toBe(true);
      expect(
        command.safeParse({
          action: "save",
          id: crypto.randomUUID(),
          revision: 1,
          edits: { [l + 1]: "x" },
        }).success,
      ).toBe(true);
    },
  );
}
it("recognizes full-width and native digits without changing evidence", () => {
  expect(digits("१२৩৪૫૬௭௮౯０")).toEqual("1234567890");
  expect(mask("電話 １２３４５６７８９０").masked).toBe("電話 **********");
  const quote = "納期は２０２７年３月１日です。";
  expect(analyze(quote).items.find((i) => i.category === 6)).toMatchObject({
    quote,
    status: "confirmed",
  });
});
it("segments mixed scripts and flags Japanese expressions, including sentences without spaces", () => {
  const text = "なるべく早く！検討します。いつですか？अगले हफ़्ते।";
  expect(split(text)).toHaveLength(4);
  expect(analyze(text).items.some((i) => i.status === "confirmed")).toBe(false);
  expect(
    analyze(text).items.some((i) => i.flags.includes("なるべく早く")),
  ).toBe(true);
});
