import { test, expect } from "@playwright/test";
test.use({
  channel: "msedge",
  permissions: ["clipboard-read", "clipboard-write"],
});
for (const width of [360, 1280])
  test("review " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("http://127.0.0.1:3421");
    if (width === 360)
      await page.route("**/api/review", (route) => route.abort());
    await page.getByText("Try an example").click();
    await page.getByText("Review request").click();
    await expect(page.locator("article").first()).toBeVisible();
    await page.getByText("Brief", { exact: true }).click();
    await expect(page.locator("textarea")).toHaveValue(/bakery/);
    await expect(page.locator("textarea")).not.toHaveValue(/next week/);
    await page.getByText("Copy", { exact: true }).click();
    await expect(page.getByText("Copied")).toBeVisible();
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width);
    for (const tab of ["Questions", "Checklist"]) {
      await page.getByText(tab, { exact: true }).click();
      await expect(page.locator("textarea")).not.toHaveValue("");
    }
  });
