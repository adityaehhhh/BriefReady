import { test, expect } from "@playwright/test";
import strings from "../app/chat/strings.json";
import { languages } from "../app/languages";
test.use({ channel: "msedge", viewport: { width: 360, height: 800 } });
test("developer and client chat on a phone in eight languages", async ({
  page,
}) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(6000);
  await page.goto("http://127.0.0.1:3421/demo/live");
  for (const lang of languages) {
    const t = strings[lang];
    await page.locator(".locale-menu select").selectOption(lang);
    await page.locator(".ask-launch").first().click();
    const box = page.locator("dialog[open]");
    await box.getByRole("button", { name: t.problems, exact: true }).click();
    await expect(box.locator("mark").first()).toHaveText(/clean|modern/);
    await expect(
      box.getByText(t.absent, { exact: true }).first(),
    ).toBeVisible();
    expect(await box.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
    await page.keyboard.press("Escape");
    await page.locator(".phone .ask-launch").click();
    await box.getByRole("button", { name: t.explain, exact: true }).click();
    await expect(box.getByText(t.noPick).first()).toBeVisible();
    await expect(page.locator(".phone input[type=radio]:checked")).toHaveCount(
      0,
    );
    await box.getByRole("button", { name: t.close, exact: true }).click();
  }
  await page.locator(".conversation header button").first().click();
  await page.locator(".ask-launch").first().click();
  await expect(page.locator(".ask-exchange")).toHaveCount(0);
});
