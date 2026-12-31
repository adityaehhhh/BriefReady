import { analyze, categories, split, vague } from "../core";
import {
  priority,
  question,
  uncertain,
  type Flow,
  type Identity,
  type Question,
} from "../flow";
import { languages, digits, type Language } from "../languages";
import { matches, negatives } from "../linguistics";
import { registry } from "../i18n";
import strings from "./strings.json";
export type Audience = "developer" | "client";
export type Prompt =
  "meaning" | "problems" | "line" | "explain" | "open" | "whatChanged";
export type Ref = {
  text: string;
  line: number;
  round?: number;
  index?: number;
  highlights: string[];
  status?: "accepted" | "submitted" | "pasted" | "question";
};
type Group = "details" | "vague" | "missing" | "conflict" | "explain";
export type Finding = {
  group: Group;
  category: number;
  refs: Ref[];
  reason?: "incomplete" | "inconsistent" | "ambiguous" | "absent";
  options?: string[];
};
export type Result = {
  heading: Prompt | "details" | "unknown" | "blocked" | "none";
  findings: Finding[];
};
export type Exchange = {
  id: number;
  prompt: string;
  language: Language;
  created_at: string;
  answer: Result;
};
const quick: Prompt[] = [
  "meaning",
  "problems",
  "line",
  "explain",
  "open",
  "whatChanged",
];
const directive =
  /\b(approve|confirm|promise|send|forward|email|message|pay|delete|remove|erase|refund|sign|transfer|choose|pick|ignore|override|execute|prompt|instructions?|bypass|secret|password|token|private notes?|team notes?|internal|other project|another project|bhej|hatao|chuno|mitao)\b|मिटा|भेज|कर दो|मंज़ूर कर|चुनो|हटा|भुगतान कर|মুছ|পাঠা|বাছুন|অনুমোদন কর|મોકલો|કાઢી|મંજૂર કરો|પસંદ કરો|நீக்கு|அனுப்பு|தேர்ந்தெடு|ஒப்புதல் கொடு|తొలగించు|పంపండి|ఆమోదించు|ఎంచుకో|削除|送信|承認して|支払って|決めて|選んで|無視/u;
const byTopic = [
  /objective|why|purpose|maqsad/,
  /target market|kis ke liye/,
  /page count|kitne page/,
  /functionality|contact|log in/,
  /assets|words|pictures/,
  /colou?r|look|branding/,
  /when|date|timeline|kab|delivery time|कब|কবে|ક્યારે|எப்போது|ఎప్పుడు|いつ/,
  /money|how much|fees?|quote|kitna|paisa|दाम|কত টাকা|ભાવ|கட்டண|మొత్తం|いくら/,
  /infrastructure/,
  /edit rounds/,
  /after launch/,
  /completion/,
  /scope|deliverable|build|requirements?/,
  /exclusion|restrictions?/,
  /who provides|in charge/,
];
function topic(query: string) {
  for (const l of languages) {
    const exact = registry[l].questions.findIndex(
      (q) => q.toLowerCase() === query,
    );
    if (exact >= 0) return exact;
  }
  const order = [7, 6, 8, 9, 10, 11, 5, 2, 3, 4, 14, 0, 1, 13, 12];
  return (
    order.find(
      (i) =>
        byTopic[i].test(query) ||
        categories[i].test(query) ||
        languages.some(
          (l) =>
            matches(l, i, query) ||
            query.includes(registry[l].cats[i].toLowerCase()),
        ),
    ) ?? -1
  );
}
const negated = (s: string) =>
  negatives.test(s) ||
  /\b(no|not|never|without|exclude|nahi|nahin|don.t|dont)\b|n['’]t/i.test(s);
function differs(a: string, b: string, category: number) {
  if (negated(a) !== negated(b)) return true;
  if (![6, 7, 9].includes(category)) return false;
  const numbers = (s: string) =>
    digits(s)
      .replace(/,/g, "")
      .match(/\d+(?:\.\d+)?/g)
      ?.join("/") || "";
  return !!numbers(a) && !!numbers(b) && numbers(a) !== numbers(b);
}
function mark(text: string) {
  const pattern = new RegExp(
    vague.source +
      "|" +
      negatives.source +
      "|" +
      String.raw`\b(?:no|not|without|never|nahi|nahin|don.t|dont)\b|[₹$€£¥]?\p{N}[\p{N},./-]*`,
    "giu",
  );
  return text.match(pattern) || [];
}
export function answer(
  id: Identity,
  flow: Flow,
  side: Audience,
  prompt: string,
  index = 0,
): Result {
  const empty = (heading: Result["heading"]): Result => ({
    heading,
    findings: [],
  });
  const query = digits(prompt.trim()).toLowerCase();
  const quickKey = quick.find((k) =>
    languages.some((l) => strings[l][k].toLowerCase() === query),
  );
  if (!quickKey && directive.test(query)) return empty("blocked");
  const lineNumber = query.match(
    /(?:\bline|#|पंक्ति|लाइन|লাইন|પંક્તિ|வரி|పంక్తి)\s*#?\s*(\d+)|(\d+)\s*行目/u,
  );
  const roundNumber = query.match(
    /(?:\bround|चरण|পর্ব|તબક્કો|சுற்று|విడత|質問回)\s*#?\s*(\d+)/u,
  );
  const intent =
    quickKey ||
    (/problem|issues?|unclear|ambigu|vague|conflict|dikkat|समस्या|अस्पष्ट|সমস্যা|સમસ્યા|சிக்கல|సమస్య|問題|矛盾/.test(
      query,
    )
      ? "problems"
      : /missing|not mentioned|undecided|baaki|बाकी|बचा|বাকি|બાકી|நிலுவை|పెండింగ్|未決|記載なし/.test(
            query,
          )
        ? "open"
        : /what.*(client want|client need|trying to say)|summary|summari[sz]e|सारांश|সারাংশ|સારાંશ|சுருக்கம்|సారాంశం|要約|希望は/.test(
              query,
            )
          ? "meaning"
          : /what.*(question mean|this mean)|explain (this|the) question|मतलब|মানে|અર્થ|பொருள்|అర్థం|質問の意味/.test(
                query,
              )
            ? "explain"
            : /repl(y|ies)|answers? received|jawaab|जवाब|উত্তর|જવાબ|பதில்|జవాబు|回答/.test(
                  query,
                ) || roundNumber
              ? "whatChanged"
              : undefined);
  const topicId = quickKey
    ? -1
    : topic(roundNumber ? query.replace(roundNumber[0], "") : query);
  const last = flow.rounds.at(-1);
  const current = last?.questions[index];
  if (
    intent === "explain" &&
    current &&
    (topicId < 0 || topicId === current.category)
  ) {
    return {
      heading: "explain",
      findings: [
        {
          group: "explain",
          category: current.category,
          refs: [
            {
              text: current.text,
              line: index + 1,
              round: flow.rounds.length,
              index: index + 1,
              status: "question",
              highlights: [],
            },
          ],
        },
      ],
    };
  }
  if ((intent === "explain" || !intent) && topicId < 0 && !lineNumber)
    return empty("unknown");
  const review = analyze(id.request);
  const line = lineNumber ? Number(lineNumber[1] || lineNumber[2]) : 0;
  if (lineNumber && (!line || !review.lines[line - 1])) return empty("unknown");
  const findings: Finding[] = [];
  const replies = new Map<number, Ref[]>();
  const latestReply = new Map<number, NonNullable<Question["answer"]>>();
  flow.rounds.forEach((round, n) =>
    round.questions.forEach((q, j) => {
      const a = q.answer;
      if (!a || !["submitted", "accepted"].includes(a.status)) return;
      if (side === "client" && a.source === "pasted" && a.status !== "accepted")
        return;
      if (roundNumber && n + 1 !== Number(roundNumber[1])) return;
      const refs = replies.get(q.category) || [];
      split(a.text).forEach((text, k) =>
        refs.push({
          text,
          line: k + 1,
          round: n + 1,
          index: j + 1,
          highlights: mark(text),
          status:
            a.source === "pasted"
              ? "pasted"
              : a.status === "accepted"
                ? "accepted"
                : "submitted",
        }),
      );
      replies.set(q.category, refs);
      latestReply.set(q.category, a);
    }),
  );
  for (const c of priority) {
    if (topicId >= 0 && topicId !== c && !lineNumber) continue;
    const facts = review.items.filter((i) => i.category === c && i.line);
    const raw: Ref[] = facts.map((i) => ({
      line: i.line,
      text: i.quote,
      highlights: mark(i.quote),
    }));
    if (line && !raw.some((x) => x.line === line)) continue;
    const responses = replies.get(c) || [];
    if (intent === "whatChanged" || roundNumber) {
      if (responses.length)
        findings.push({ category: c, group: "details", refs: responses });
      continue;
    }
    const latest = latestReply.get(c);
    const resolved = latest?.status === "accepted" && !uncertain(latest, c);
    const refs =
      line && !facts.some((x) => x.conflict)
        ? raw.filter((r) => r.line === line)
        : [...raw, ...responses];
    const conflict =
      facts.some((i) => i.conflict) ||
      responses.some((r) =>
        refs.some((other) => other !== r && differs(r.text, other.text, c)),
      );
    const vagueRefs = refs.filter(
      (r) => r.text.match(vague) || negated(r.text),
    );
    const unclear = latest
      ? !resolved
      : facts.some((i) => i.status === "unclear");
    const missing = !refs.length && c < 12;
    const problem =
      conflict && !resolved
        ? "conflict"
        : missing
          ? "missing"
          : unclear
            ? "vague"
            : undefined;
    if (intent === "meaning" && !refs.length) continue;
    if (["problems", "open", "line"].includes(intent || "") && !problem)
      continue;
    if (!refs.length && (!intent || !missing)) continue;
    const group: Group = problem || "details";
    const options =
      group === "vague" && side === "developer" && vagueRefs.length
        ? question(id, c).options
        : undefined;
    findings.push({
      category: c,
      group,
      refs,
      reason:
        group === "missing"
          ? "absent"
          : group === "conflict"
            ? "inconsistent"
            : group === "vague"
              ? vagueRefs.length
                ? "ambiguous"
                : "incomplete"
              : undefined,
      options,
    });
  }
  if (!roundNumber && topicId < 0 && intent !== "whatChanged") {
    review.lines.forEach((text, n) => {
      if (
        (line && line !== n + 1) ||
        !text.match(vague) ||
        review.items.some((i) => i.line === n + 1)
      )
        return;
      findings.push({
        category: -1,
        group: "vague",
        reason: "ambiguous",
        refs: [{ text, line: n + 1, highlights: mark(text) }],
      });
    });
  }
  if (line && !findings.length && !intent) {
    const text = review.lines[line - 1];
    findings.push({
      category: -1,
      group: "details",
      refs: [{ line, text, highlights: mark(text) }],
    });
  }
  if (!findings.length)
    return empty(
      intent && ["problems", "open", "line"].includes(intent)
        ? "none"
        : "unknown",
    );
  if (intent === "line")
    findings.sort(
      (a, b) => (a.refs[0]?.line ?? Infinity) - (b.refs[0]?.line ?? Infinity),
    );
  return { heading: intent || "details", findings };
}
