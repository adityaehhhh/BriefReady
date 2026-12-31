import { createHmac } from "node:crypto";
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

test("signed test checkout, capture, change and refund", async ({
  page,
  browser,
}) => {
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

  await page.getByRole("checkbox", { name: /Test advance/ }).check();
  await page.getByLabel("Advance amount").fill("125.50");
  await page.getByLabel("Developer identity").fill("Studio One");
  await page.getByLabel("What it covers").fill("Homepage");
  await page.getByLabel("Refund terms").fill("Full refund before approval");
  await page.getByText("Share for approval").click();
  await expect(page.getByText(/Payment pending/).first()).toBeVisible();
  const client = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  const sign = (s: string, key = "hook-fixture") =>
    createHmac("sha256", key).update(s).digest("hex");
  await client.route("https://checkout.razorpay.com/**", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: "window.Razorpay=class {constructor(o){window.fixture=o}open(){}}",
    }),
  );
  await client.goto(address);
  await expect(client.getByText("INR 125.50")).toBeVisible();
  async function verify() {
    await client.getByText("Email payment code").click();
    await expect(
      client.getByLabel("Payment code", { exact: true }),
    ).toBeVisible();
    const inbox = await (await page.request.get(mail + "/messages")).json();
    const msg = inbox.messages.find(
      (m: { To: { Address: string }[] }) => m.To[0].Address === email,
    );
    const mailBody = await (
      await page.request.get(mail + "/message/" + msg.ID)
    ).json();
    const code = mailBody.Text.match(/\d{6}/)[0];

    await client.getByLabel("Payment code", { exact: true }).fill(code);
  }
  await client.getByRole("checkbox", { name: /reviewed the brief/ }).check();
  await verify();
  await client.getByText("Open test Checkout").click();
  await client.waitForFunction(() => !!(window as any).fixture, null, {
    timeout: 8000,
  });
  const oid = await client.evaluate(() => (window as any).fixture.order_id);
  const payment = "pay_" + oid.slice(6);
  const signature = sign(oid + "|" + payment, "checkout-fixture");
  await client.evaluate((data) => (window as any).fixture.handler(data), {
    razorpay_order_id: oid,
    razorpay_payment_id: payment,
    razorpay_signature: signature,
  });
  await expect(client.getByText("Email approval code")).toHaveCount(0);
  const hook = (event: string, payload: object, invalid = false) => {
    const data = JSON.stringify({ event, payload });
    return page.request.post(base + "/api/razorpay", {
      data,
      headers: { "x-razorpay-signature": invalid ? "invalid" : sign(data) },
    });
  };
  const capture = (amount = 12550, invalid = false) =>
    hook(
      "payment.captured",
      {
        payment: {
          entity: {
            id: payment,
            order_id: oid,
            amount,
            currency: "INR",
            captured: true,
            status: "captured",
          },
        },
      },
      invalid,
    );
  expect((await capture(12550, true)).status()).toBe(400);
  expect((await capture(12549)).status()).toBe(422);
  expect((await capture()).status()).toBe(204);
  expect((await capture()).status()).toBe(204);
  await expect(client.getByText("Email approval code")).toBeVisible({
    timeout: 9000,
  });
  await expect(page.getByText(/Test receipt/)).toBeVisible({ timeout: 9000 });
  await client.getByText("Request a change").click();
  await client.getByLabel("Change details").fill("Change layout");
  await client.getByText("Submit change request").click();
  await expect(client.getByText(/brief changed/)).toBeVisible();
  await verify();
  await client.getByText("Request full test refund").click();
  await expect(client.getByText(/Refund pending/).first()).toBeVisible();
  expect(
    (
      await hook("refund.processed", {
        refund: {
          entity: {
            id: "rfnd_Test",
            payment_id: payment,
            currency: "INR",
            amount: 12550,
            status: "processed",
          },
        },
      })
    ).status(),
  ).toBe(204);
  await expect(client.getByText(/Refunded/).first()).toBeVisible({
    timeout: 9000,
  });
  await client.close();
});
