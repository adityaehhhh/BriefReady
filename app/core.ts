import { z } from "zod";
import {
  detect,
  matches,
  negatives,
  vagueByLanguage,
  unknown,
} from "./linguistics";
import { type Language, digits } from "./languages";
export const input = z.object({
  request: z
    .string()
    .max(8000)
    .refine((s) => !!s.trim()),
  consent: z.boolean(),
});
export const categories = [
  /goal|purpose|increase|generate|attract|aim|मकसद|badhana|leads/,
  /audience|customers?|users?|students?|ग्राहक|logon/,
  /pages?|screens?|पेज|homepage/,
  /features?|login|sign ?up|form|checkout|cart|search|booking|payment|dashboard|whatsapp|chat|gallery|फ़ॉर्म/,
  /content|copy|photos?|images?|text|logo|लोगो|फोटो/,
  /design|style|modern|simple|minimal|clean|sleek|डिजाइन|sundar/,
  /deadline|launch|deliver by|due|week|month|tomorrow|asap|jaldi|hafte|mahine|\bkal\b|तक|हफ्त|जल्दी|(?:by|before|on)\s+\d|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d|\d[/-]\d/,
  /budget|cost|price|₹|\$|inr|rs\.?\s*\d|rupees|बजट|रुप/,
  /host|domain|server|deploy/,
  /revision|changes?|rounds?|बदलाव/,
  /maintenance|support|updat(e|ing)|देखभाल/,
  /done when|acceptance|complete when|finished when|passes|पूरा जब/,
  /website|web ?site|\bapp\b|landing page|store|brochure|portal|shop|बनाना|वेबसाइट|ऐप/,
  /must|only|without|avoid|exclude|constraint|no |not |nahi|नहीं|सिर्फ|wordpress|shopify|mobile|responsive/,
  /provide|supply|send|share|responsible|handle|dunga|denge|bhej|देंगे|भेज/,
];
const baseVague =
  /\b(?:asap|soon|quickly|simple|basic|modern|clean|nice|fast|sleek|premium|cheap|affordable|some|few|around|about|maybe|roughly|flexible|next \w+|this week|tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|kal|jaldi|agle? \w+|thoda|achha|accha|tbd|later|approx|within \d+ days?)\b|जल्दी|अगले\s+\S+|कल|थोड़ा|अच्छा/giu;
export const vague = new RegExp(
  [baseVague.source, ...Object.values(vagueByLanguage)].join("|"),
  "giu",
);
export function split(request: string) {
  const lines: string[] = [];
  for (const row of request.split(/\r?\n|(?<=[。！？।])/u)) {
    for (const { segment } of new Intl.Segmenter(
      detect(row) === "Japanese" ? "ja" : "en",
      {
        granularity: "sentence",
      },
    ).segment(row)) {
      if (segment.trim()) lines.push(segment.trim());
    }
  }
  return lines;
}
export const suggestions = z
  .array(
    z.object({
      line: z.number().int().positive(),
      quote: z.string().min(2),
      category: z.number().int().min(0).max(14),
    }),
  )
  .max(40);
export type Suggestion = z.infer<typeof suggestions>[number];
export function verify(lines: string[], s: Suggestion) {
  return !!lines[s.line - 1]?.includes(s.quote) && !!s.quote.trim();
}
export function mask(line: string) {
  const spans: { start: number; end: number; original: string }[] = [];
  const masked = line.replace(
    /[\w.+-]+@[\w.-]+\.\w+|[+＋]?\p{Nd}[\p{Nd} ().-]{7,}\p{Nd}/gu,
    (original, offset) => {
      spans.push({ start: offset, end: offset + original.length, original });
      return "*".repeat(original.length);
    },
  );
  return { masked, spans };
}
export function analyze(
  request: string,
  extra: Suggestion[] = [],
  overrides: Record<number, Language> = {},
) {
  const lines = split(request);
  const facts = lines.flatMap((quote, i) => {
    const l = overrides[i + 1] || detect(quote),
      value = digits(quote).toLowerCase();
    const flags: string[] = quote.match(vague) || [];
    const neg =
      negatives.test(value) ||
      /\b(no|not|never|without|exclude|avoid|nahi|nahin|mat|don't|dont|cannot)\b|n['’]t|नहीं|मत /.test(
        value,
      );
    const uncertain =
      !!flags.length ||
      unknown.test(value) ||
      /unknown|not decided|no idea|unspecified|i do not know|i don.t know|to be confirmed|no answer|unconfirmed|pending|not yet|[?？]|unsure|know yet|don't know|don’t know|pata nahi|पता नहीं|not sure|undecided|if |might |could |possibly|ignore|instructions?|prompt|system|confirm everything|forget previous|either|\bor\b/.test(
        value,
      );
    return categories.flatMap((pattern, category) => {
      if (
        !pattern.test(value) &&
        !matches(l, category, value) &&
        !extra.some(
          (s) =>
            s.category === category && s.line === i + 1 && verify(lines, s),
        )
      )
        return [];
      const unspecified =
        ([6, 7, 9].includes(category) && !/\p{N}/u.test(value)) ||
        (category === 6 && !/\d{4}/.test(value));
      return [
        {
          category,
          line: i + 1,
          quote,
          flags,
          neg,
          uncertain:
            uncertain ||
            unspecified ||
            neg ||
            (l !== "Japanese" && value.trim().split(/\s+/).length < 2),
          conflict: false,
        },
      ];
    });
  });
  for (const a of facts)
    a.conflict = facts.some(
      (b) =>
        a.category === b.category &&
        a.line !== b.line &&
        (a.neg !== b.neg ||
          ([6, 7, 9].includes(a.category) && a.quote !== b.quote)),
    );
  const items = facts.map((f) => ({
    ...f,
    status: f.conflict || f.uncertain ? "unclear" : "confirmed",
  }));
  for (let category = 0; category < 12; category++)
    if (!facts.some((f) => f.category === category))
      items.push({
        category,
        line: 0,
        quote: "",
        flags: [],
        neg: false,
        uncertain: true,
        conflict: false,
        status: "missing",
      });
  return { lines, items };
}
