import { test, expect, type Page } from "@playwright/test";
import { generateSync } from "otplib";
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
test("local Supabase owner and teammate", async ({ page, browser }) => {
  test.setTimeout(45000);
  page.setDefaultTimeout(7500);
  const stamp = Date.now();
  const team = "team" + stamp + "@example.com";
  await login(page, "owner" + stamp + "@example.com");
  await page.getByText("New project").click();
  await page.getByLabel("Project name").fill("Tea shop");
  await page.getByLabel("Client approver").fill("Ada");
  await page.getByLabel("Client email").fill("ada@example.com");
  await page
    .getByLabel("Original request")
    .fill("Build a website. Launch next week.");
  await page.getByText("Save project").click();
  await page.getByText("Brief", { exact: true }).click();
  await page.locator("textarea").fill("My notes");
  await page.getByText("Save changes").click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const post = (data: object) =>
    page.request.post(base + "/api/account", {
      headers: { Origin: base },
      data,
    });
  const state = await (await post({ action: "session" })).json();
  const id = state.projects[0].id;
  expect(
    (await post({ action: "save", id, revision: 1, edits: {} })).status(),
  ).toBe(409);
  await page.getByText("Dashboard", { exact: true }).click();
  await page.getByPlaceholder("Invite teammate").fill(team);
  await page.getByRole("button", { name: "Invite teammate" }).click();
  await expect(page.getByText("Remove", { exact: true })).toBeVisible();
  const second = await browser.newPage({
    viewport: { width: 360, height: 790 },
  });
  second.setDefaultTimeout(7500);
  await login(second, team);
  const denied = await second.request.post(base + "/api/account", {
    headers: { Origin: base },
    data: { action: "session" },
  });
  expect((await denied.json()).projects).toHaveLength(0);
  await second.getByText("Accept team invitation").click();
  await second.getByRole("button", { name: /Tea shop/ }).click();
  await expect(second.getByText("Delete project")).toHaveCount(0);
  expect(
    (
      await second.request.post(base + "/api/account", {
        headers: { Origin: base },
        data: { action: "delete", id, revision: 2 },
      })
    ).status(),
  ).toBe(409);
  await second.getByRole("checkbox").first().click();
  await expect(second.getByRole("checkbox").first()).toBeChecked();
  await second.getByPlaceholder("Add comment").fill("First comment");
  await second.getByRole("button", { name: "Add comment" }).click();
  await expect(second.getByText("First comment")).toBeVisible();
  expect(
    await second.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.getByText("Refresh", { exact: true }).click();
  await expect(page.getByText("First comment")).toBeVisible();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  await page.getByText("Remove", { exact: true }).click();
  await expect(page.getByText("Remove", { exact: true })).toHaveCount(0);
  await second.getByText("Refresh", { exact: true }).click();
  await expect(second.getByText(/No projects yet/)).toBeVisible();
  await second.close();
  await page.getByText("Review brief").click();
  await page.getByText("Brief", { exact: true }).click();
  await expect(page.locator("textarea")).toHaveValue("My notes");
  await page.getByText("Dashboard", { exact: true }).click();
  page.on("dialog", (d) => d.accept());
  await page.getByText("Close project").click();
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await page.getByText("Delete project").click();
  await expect(page.getByText(/No projects yet/)).toBeVisible();
  await page.locator("summary").click();
  await page.getByText("Enable two-factor authentication").click();
  const secret = await page.locator("code").innerText();
  await page.locator("input[name=code]").fill(generateSync({ secret }));
  await page.getByText("Verify code").click();
  await expect(page.getByText("New project")).toBeVisible();
  await page.locator("summary").click();
  await expect(
    page.getByText("Two-factor authentication enabled"),
  ).toBeVisible();
  await page.getByText("Sign out").click();
  await expect(page.getByText("Email me a sign-in link")).toBeVisible();
});
test("private client flow, real local approval code and revocation", async ({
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
  await client.getByText(/Use an existing template/).click();
  await expect(client.getByText("Draft saved")).toBeVisible();
  expect(
    (
      await flow({
        revision: view.flow.revision,
        action: { kind: "submit", index: 0 },
      })
    ).status(),
  ).toBe(409);
  await client.reload();
  await expect(client.getByRole("radio").first()).toBeChecked();
  await client.getByText("Send answer").click();
  await page.getByLabel("Reason for rejection").fill("Which colours?");
  await page.getByText("Return for revision").click();
  await expect(client.getByText(/Please revise/)).toBeVisible({
    timeout: 8000,
  });
  await client.getByText(/Create custom layouts/).click();
  await expect(client.getByText("Draft saved")).toBeVisible();
  await client.getByText("Send answer").click();
  await page.getByText("Accept reply").click();
  await page.getByLabel("Amount and currency").fill("INR 4200");
  const account = await (
    await page.request.post(base + "/api/account", {
      headers: { Origin: base },
      data: { action: "session" },
    })
  ).json();
  expect(account.projects[0].accepted_replies[0].text).toContain(
    "custom layouts",
  );
  expect(account.projects[0].open_topics).not.toContain(5);
  await page.getByText("Share for approval").click();
  await client.getByText("Email approval code").click();
  await expect(client.getByText(/Code sent/)).toBeVisible();
  const inbox = await (await page.request.get(mail + "/messages")).json();
  const msg = inbox.messages.find(
    (m: { To: { Address: string }[] }) => m.To[0].Address === email,
  );
  const mailBody = await (
    await page.request.get(mail + "/message/" + msg.ID)
  ).json();
  const code = mailBody.Text.match(/\d{6}/)[0];
  await client.getByLabel("Approval code", { exact: true }).fill(code);
  await expect(
    client.getByText("Confirm brief", { exact: true }),
  ).toBeDisabled();
  await client.getByRole("checkbox").check();
  await client.getByLabel("Approval code", { exact: true }).fill("000000");
  await client.getByText("Confirm brief", { exact: true }).click();
  await expect(client.getByText(/Check the code/)).toBeVisible();
  await client.getByLabel("Approval code", { exact: true }).fill(code);
  await client.getByText("Confirm brief", { exact: true }).click();
  await expect(client.getByText(/Locked version 1/)).toBeVisible();
  expect(
    await client.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await expect(page.getByText(/Locked version 1/)).toBeVisible({
    timeout: 8000,
  });
  await page.getByText("Revoke link").click();
  await expect(page.getByText("Create private link")).toBeVisible();
  await client.reload();
  await expect(client.getByText(/Invalid link, closed project/)).toBeVisible();
  await client.close();
});
test("chat history is scoped, read-only and cited across owner and client sessions", async ({
  page,
  browser,
}) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(7500);
  const post = (path: string, data: object) =>
    page.request.post(base + "/api/" + path, {
      headers: { Origin: base },
      data,
    });
  await login(page, "chat" + Date.now() + "@example.com");
  const create = async (title: string, request: string) => {
    const r = await post("account", {
      action: "create",
      title,
      request,
      client_name: "Ada",
      client_email: "ada@example.com",
      client_language: "English",
      edits: { English1: "Internal-only text" },
    });
    return (await r.json()).created as string;
  };
  const id = await create(
    "Cedar",
    "We need a website. Use a modern design. Budget ₹3000.",
  );
  const other = await create(
    "Other project",
    "A website for another customer.",
  );
  await page.goto(base + "/rounds/" + id);
  await page.getByText("Create private link").click();
  const url = await page.getByLabel("URL", { exact: true }).inputValue();
  const token = url.split("#")[1];
  await page.getByRole("checkbox", { name: /design references/ }).check();
  await page.getByRole("button", { name: /Open round/ }).click();
  await expect(page.getByText(/Review replies/)).toBeVisible();
  await page.locator(".ask-launch").click();
  const box = page.locator("dialog[open]");
  await box
    .getByRole("button", { name: "Which line has the problem?" })
    .click();
  await expect(box.getByText("Request · Line 2")).toBeVisible();
  await expect(box.locator("mark").first()).toHaveText("modern");
  await box.locator("input").fill("What is the budget?");
  await box.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(box.getByText("Budget ₹3000.")).toBeVisible();
  await page.reload();
  await page.locator(".ask-launch").click();
  await expect(box.locator(".ask-prompt")).toHaveCount(2);
  const chat = (params: object) =>
    post("chat", { language: "English", ...params });
  expect((await (await chat({ id: other })).json()).messages).toHaveLength(0);
  expect((await chat({ id, token })).status()).toBe(400);
  expect(
    (await chat({ token, action: "approve", prompt: "approve" })).status(),
  ).toBe(400);
  const guest = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  guest.setDefaultTimeout(7500);
  await guest.goto(url);
  const unauthorized = await guest.request.post(base + "/api/chat", {
    headers: { Origin: base },
    data: { id, language: "English" },
  });
  expect(unauthorized.status()).toBe(401);
  await guest.locator(".ask-launch").click();
  const clientBox = guest.locator("dialog[open]");
  await expect(clientBox.getByText(/Start with a question/)).toBeVisible();
  await clientBox.getByText("What does this question mean?").click();
  await expect(clientBox.getByText(/No option is selected/)).toBeVisible();
  await clientBox.locator("input").fill("Delete this project");
  await clientBox.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(clientBox.getByText(/I cannot approve/)).toBeVisible();
  await guest.reload();
  await guest.locator(".ask-launch").click();
  await expect(clientBox.locator(".ask-prompt")).toHaveCount(2);
  const clientHistory = await (await chat({ token })).json();
  expect(JSON.stringify(clientHistory)).not.toContain("Internal-only text");
  expect(JSON.stringify(clientHistory)).not.toContain("What is the budget?");
  expect(JSON.stringify(await (await chat({ id })).json())).not.toContain(
    "Delete this project",
  );
  await guest.keyboard.press("Escape");
  await guest.getByText(/Use an existing template/).click();
  await guest.getByText("Send answer").click();
  await expect(guest.getByText(/Sent. You can edit/)).toBeVisible();
  await box.getByRole("button", { name: "What did the client reply?" }).click();
  await expect(box.getByText(/Round 1 · Reply 1 · Line 1/)).toBeVisible();
  await page.keyboard.press("Escape");
  // Chat reads the newest reply independently of the editor's version.
  await page.reload();
  await page.getByText("Revoke link").click();
  await expect(page.getByText("Create private link")).toBeVisible();
  expect((await chat({ token })).status()).toBe(404);
  await guest.close();
});
