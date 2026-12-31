"use client";
import { useEffect, useState } from "react";
import { LanguageMenu } from "./LanguageMenu";
import { parseLanguage, type Language } from "./languages";
import { accounts, labels } from "./i18n";
export default function LocalizedError({ reset }: { reset?: () => void }) {
  const [l, L] = useState<Language>("English");
  useEffect(() => {
    L(parseLanguage(localStorage.getItem("briefready-ui")));
  }, []);
  const t = labels(l);
  return (
    <div>
      <header>
        <nav className="flex justify-between items-center">
          <strong>BriefReady</strong>
          <LanguageMenu lang={l} change={L} />
        </nav>
      </header>
      <main className="workspace">
        <section>
          <h2>
            {reset ? accounts[l].error : t("Page not found", "Page nahi mila")}
          </h2>
          {reset && (
            <button onClick={reset}>
              {t("Please try again.", "Phir try karein.")}
            </button>
          )}
          <a href="/">{t("Back to home", "Home par jaayein")}</a>
        </section>
      </main>
    </div>
  );
}
