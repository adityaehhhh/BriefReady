import { test, expect } from "@playwright/test";
import { languages, locale } from "../app/languages";
import { accounts, registry, labels } from "../app/i18n";
const base = "http://127.0.0.1:3421",
  mail = "http://127.0.0.1:54324/api/v1";
test.use({ channel: "msedge", viewport: { width: 360, height: 800 } });
for (const lang of languages.slice(2))
  test(lang + " guest mobile workflow and live demo", async ({ page }) => {
    page.setDefaultTimeout(5500);
    const t = registry[lang];
    await page.goto(base);
    await page.locator(".locale-menu select").selectOption(lang);
    await expect(page.locator("html")).toHaveAttribute("lang", locale[lang]);
    await page.getByRole("button", { name: t.sample, exact: true }).click();
    await page.getByRole("button", { name: t.run, exact: true }).click();
    await expect(page.locator("article").first()).toBeVisible();
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await page.getByRole("button", { name: t.original, exact: true }).click();
    await page
      .locator(".sentence-tools select")
      .first()
      .selectOption("English");
    await expect(page.locator(".sentence").first()).toContainText(
      t.example.slice(0, 8),
    );
    await page.locator(".sentence-tools select").first().selectOption(lang);
    await page.locator(".tabs button").nth(2).click();
    await expect(page.locator(".output")).toHaveValue(new RegExp(t.cats[7]));
    await page.locator(".locale-menu select").selectOption("English");
    await expect(page.locator(".output")).toHaveValue(
      new RegExp(t.example.slice(0, 7)),
    );
    await page.locator(".locale-menu select").selectOption(lang);
    await page.goto(base + "/demo/live");
    await expect(page.locator(".phone h3").first()).toHaveText(t.questions[5]);
    await expect(page.locator(".phone .choice")).toHaveCount(4);
    await page.locator(".locale-menu select").selectOption("English");
    await expect(page.locator(".phone h3").first()).toHaveText(
      registry.English.questions[5],
    );
    await expect(page.locator(".phone")).toContainText(t.questions[5]);
    await page.locator(".locale-menu select").selectOption(lang);
    await page.locator(".phone .choice").first().click();
    await page.locator(".phone .primary").click();
    await page.getByText(labels(lang)("Accept reply", "")).click();
    await page.getByText(labels(lang)("Share for approval", "")).click();
    await expect(page.locator(".phone .confirm")).toBeVisible();
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(360);
  });
test("Japanese account, Bengali client, independent emails, dashboard and approval", async ({
  page,
  browser,
}) => {
  page.setDefaultTimeout(9000);
  test.setTimeout(50000);
  const account = "jp" + Date.now() + "@example.com",
    customer = "bn" + Date.now() + "@example.com";
  const inbox = async (email: string) => {
    let message = "";
    await expect
      .poll(async () => {
        const box = await (await page.request.get(mail + "/messages")).json();
        message = box.messages.find(
          (m: { To: { Address: string }[] }) => m.To[0].Address === email,
        )?.ID;
        return !!message;
      })
      .toBe(true);
    return (await page.request.get(mail + "/message/" + message)).json();
  };
  const a = accounts.Japanese,
    t = registry.Japanese,
    tr = labels("Japanese"),
    b = labels("Bengali");
  await page.goto(base);
  await page.locator(".locale-menu select").selectOption("Japanese");
  await page.getByRole("button", { name: a.login, exact: true }).click();
  await page.locator("input[type=email]").fill(account);
  await page.getByText(a.send).click();
  await expect(page.getByText(a.sent)).toBeVisible();
  const body = await inbox(account);
  expect(body.HTML.includes("ログイン")).toBe(true);
  const login = body.HTML.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&");
  if (!/^http:\/\/(localhost|127\.0\.0\.1):54321\//.test(login))
    throw Error("Expected local link");
  await page.goto(login);
  await page.getByText(a.new).click();
  await page.getByLabel(a.title).fill("テスト");
  await page.getByLabel(a.client, { exact: true }).fill("মায়া");
  await page.getByLabel(a.address).fill(customer);
  await page.locator("select[name=language]").selectOption("Bengali");
  await page.getByLabel(a.clientText).fill(registry.Bengali.example);
  await page.getByText(a.save).click();
  await page.getByText(a.dashboard, { exact: true }).click();
  await page.getByText(tr("Client rounds & approvals", "") + " →").click();
  await page.getByText(tr("Create private link", "")).click();
  const url = await page.getByLabel("URL", { exact: true }).inputValue();
  await page.getByText(tr("Share for approval", "")).click();
  await expect(page.getByText(tr("Client summary", ""))).toBeVisible();
  const client = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  client.setDefaultTimeout(9000);
  await client.goto(url);
  await client.getByText(b("Email approval code", "")).click();
  const codeBody = (await inbox(customer)).Text;
  expect(codeBody.includes("কোড")).toBe(true);
  const code = codeBody
    .match(/\d{6}/)[0]
    .replace(/[0-9]/g, (s: string) => "০১২৩৪৫৬৭৮৯"[Number(s)]);
  await client.getByRole("checkbox").check();
  await client.locator("input[inputmode=numeric]").fill(code);
  await client.getByText(b("Confirm brief", ""), { exact: true }).click();
  await expect(
    client.getByText(b("Locked version", "") + " 1", { exact: false }),
  ).toBeVisible();
  await client.close();
});
