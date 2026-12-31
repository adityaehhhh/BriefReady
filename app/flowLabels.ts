import type { Language } from "./workspace";
import type { Stage } from "./flow";
import { labels } from "./i18n";
export { labels } from "./i18n";
export const stages: Record<Stage, string> = {
  Draft: "Draft",
  Sent: "Sawaal taiyaar",
  Replied: "Jawaab mila",
  "Ready to approve": "Confirmation baaki",
  "Payment pending": "Payment baaki",
  Approved: "Confirm ho gaya",
  "Change requested": "Badlaav chahiye",
};
export function statusText(lang: Language, stage: Stage) {
  const t = labels(lang);
  return (
    t(stage, stages[stage]) +
    (stage === "Approved"
      ? ""
      : stage === "Payment pending" ||
          stage === "Sent" ||
          stage === "Ready to approve"
        ? t(" · Client’s turn", " · Client ki baari")
        : t(" · Developer’s turn", " · Developer ki baari"))
  );
}
export const eventText: Record<string, [string, string]> = {
  link: ["Private link created", "Private link bana"],
  revoke: ["Link revoked", "Link hata diya"],
  renew: ["New link requested", "Naya link chahiye"],
  round: ["Round opened", "Round shuru"],
  submit: ["Reply sent", "Jawaab bheja"],
  paste: ["Developer pasted reply", "Developer ne reply paste kiya"],
  accept: ["Reply accepted", "Jawaab maana"],
  reject: ["Reply returned", "Jawaab wapas bheja"],
  propose: ["Summary shared", "Summary share hui"],
  change: ["Change requested", "Badlaav chahiye"],
  approve: ["Version confirmed", "Version confirm hua"],
};
