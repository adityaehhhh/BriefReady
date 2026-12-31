import { test, expect } from "@playwright/test";
test.use({ channel: "msedge" });
test("live demo shows both sides, changes a price, locks two versions and resets", async ({
  page,
}) => {
  page.setDefaultTimeout(6000);
  await page.goto("http://127.0.0.1:3421/demo/live");
  const phone = page.locator(".phone");
  await phone.getByText(/Use an existing template/).click();
  await phone.getByText("Send answer").click();
  await page.getByText("Accept reply").click();
  const propose = async (amount: string) => {
    await page.getByLabel("Amount and currency").fill(amount);
    await page.getByText("Share for approval").click();
    await phone.getByRole("checkbox").check();
    await phone.getByLabel("Approval code").fill("123456");
    await phone.getByText("Confirm brief").click();
  };
  await propose("INR 39000");
  await phone.getByText("Request a change").click();
  await phone.getByLabel("Change details").fill("Please add a page");
  await phone.getByText("Submit change request").click();
  await propose("INR 41000");
  await expect(phone.getByText(/Locked version 2/)).toBeVisible();
  await expect(phone.locator("del").first()).toHaveText("INR 39000");
  await page.getByText("Reset", { exact: true }).click();
  await expect(phone.getByRole("radio").first()).not.toBeChecked();
  await expect(phone.getByText(/Locked version/)).toHaveCount(0);
});
