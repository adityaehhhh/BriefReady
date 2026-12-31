import { analyze } from "./core";
import type { Project } from "./workspace";
export function projectReview(
  p: Pick<Project, "request" | "open_topics" | "accepted_replies">,
  overrides: Record<number, import("./languages").Language> = {},
) {
  const review = analyze(p.request, [], overrides);
  for (const r of p.accepted_replies || []) {
    const held = p.open_topics?.includes(r.category) ?? true;
    review.items = review.items.filter((i) => i.category !== r.category);
    review.items.push({
      category: r.category,
      line: 0,
      quote: r.text,
      status: held ? "unclear" : "confirmed",
      flags: [],
      uncertain: held,
      neg: false,
      conflict: false,
    });
  }
  return review;
}
