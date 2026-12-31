import sharp from "sharp";
import { test, expect, type Page } from "@playwright/test";

test.use({ channel: "msedge" });
const base = "http://127.0.0.1:3421";
const mail = "http://127.0.0.1:54324/api/v1";
async function login(page: Page, email: string) {
  await page.goto(base);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator("input[type=email]").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText(/Check your email/)).toBeVisible();
  let message: string | undefined;
  await expect
    .poll(async () => {
      const inbox = await (await page.request.get(mail + "/messages")).json();
      message = inbox.messages.find(
        (m: { To: { Address: string }[] }) => m.To[0].Address === email,
      )?.ID;
      return !!message;
    })
    .toBe(true);
  const content = await (
    await page.request.get(mail + "/message/" + message)
  ).json();
  const link = content.HTML.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&");
  if (!/^http:\/\/(localhost|127\.0\.0\.1):54321\//.test(link))
    throw Error("Expected local test confirmation");
  await page.goto(link);
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
}

test("mobile private pictures and pin follow-up", async ({ page, browser }) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(8500);
  const stamp = Date.now(),
    email = "approver" + stamp + "@example.com";
  await login(page, "designer" + stamp + "@example.com");
  await page.getByText("New project").click();
  await page.getByLabel("Project name").fill("Juniper");
  await page.getByLabel("Client approver").fill("Maya");
  await page.getByLabel("Client email").fill(email);
  await page
    .getByLabel("Original request")
    .fill("Build a website. The design should be modern.");
  await page.getByText("Save project").click();
  await page.getByText("Dashboard", { exact: true }).click();
  await page.getByText(/Client rounds/).click();
  await page.getByText("Create private link").click();
  const address = await page.getByLabel("URL", { exact: true }).inputValue();
  const flow = (data: object) =>
    page.request.post(base + "/api/flow", {
      headers: { Origin: base },
      data: { token: address.split("#")[1], ...data },
    });
  const view = await (
    await flow({ revision: 0, action: { kind: "read" } })
  ).json();
  expect(view.email).toBeUndefined();
  expect(view.flow).not.toHaveProperty("challenge");
  expect(
    (
      await flow({ revision: view.flow.revision, action: { kind: "link" } })
    ).status(),
  ).toBe(422);
  await page.getByRole("checkbox", { name: /design references/ }).check();
  await page.getByRole("button", { name: /Open round/ }).click();
  await expect(page.getByText(/Review replies/)).toBeVisible();
  const client = await browser.newPage({
    viewport: { width: 360, height: 790 },
  });
  client.setDefaultTimeout(9000);
  await client.goto(address);

  const token = address.split("#")[1],
    id = (
      await (
        await page.request.post(base + "/api/account", {
          headers: { Origin: base },
          data: { action: "session" },
        })
      ).json()
    ).projects[0].id;
  const api = (data: object) =>
    client.request.post(base + "/api/pictures", {
      headers: { Origin: base },
      data,
    });
  expect((await api({ action: "list", token })).status()).toBe(401);
  expect((await api({ action: "list", id })).status()).toBe(403);
  const pics = client.locator(".pictures");
  await pics.locator("summary").click();
  await pics.getByText("Email picture code").click();
  await expect(pics.getByText("Code sent to the approver.")).toBeVisible();
  const inbox = await (await page.request.get(mail + "/messages")).json();
  const msg = inbox.messages.find(
    (m: { To: { Address: string }[] }) => m.To[0].Address === email,
  );
  const mailBody = await (
    await page.request.get(mail + "/message/" + msg.ID)
  ).json();
  const code = mailBody.Text.match(/\d{6}/)[0];

  await pics.getByLabel("Picture code").fill(code);
  await pics.getByText("Verify code").click();
  await expect(pics.getByText("No pictures yet.")).toBeVisible();
  expect((await api({ action: "verify", code, token })).status()).toBe(401);
  const buffer = await sharp({
    create: { width: 400, height: 240, channels: 3, background: "#2747d9" },
  })
    .png()
    .toBuffer();
  await pics
    .locator("input[type=file]")
    .setInputFiles({ name: "test.png", mimeType: "image/png", buffer });
  await pics.locator(".picframe").click();
  await pics.getByLabel("#1").fill("Round corners");
  await pics.getByText("Upload picture").click();
  await expect(pics.getByText(/Round 4\/5/)).toBeVisible();
  const src = base + (await pics.locator("article img").getAttribute("src"));
  expect((await client.request.get(src)).headers()["content-type"]).toBe(
    "image/webp",
  );
  expect((await client.request.get(src + "x")).status()).toBe(404);
  expect(
    await client.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await client.getByText(/Use an existing template/).click();
  await expect(client.getByText("Draft saved")).toBeVisible();
  await client.getByText("Send answer").click();
  await page.getByText("Accept reply").click();
  await expect(page.getByText("Next questions")).toBeVisible();
  const owner = page.locator(".pictures");
  await owner.locator("summary").click();
  await owner.getByText("Turn note into a question").click();
  await owner.locator("textarea").fill("Which corners should be rounded?");
  await owner.getByText("Open question round").click();
  await expect(
    client.getByRole("heading", { name: "Which corners should be rounded?", exact: true }),
  ).toBeVisible();
  await expect(
    client.locator("blockquote:visible").filter({ hasText: "#1 · Round corners" }).first(),
  ).toBeVisible();
  await page.getByText("Revoke link").click();
  await expect(page.getByText("Create private link")).toBeVisible();
  expect((await client.request.get(src)).status()).toBe(404);
  await client.close();
});
