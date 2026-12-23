import { expect, expectAccessible, expectNoSidewaysScroll, screenshot, signInAsDemo, test, WIDTHS } from "../support/fixtures";

// The shared demo, as the admin and as the employee, at phone width (and the dashboard at desktop).
// Pages are opened and checked; nothing is submitted. The AI buttons (Draft, send a reply, end
// a conversation, start a call) are never pressed, and the tripwire blocks them if one ever is.

test.describe("demo admin", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: WIDTHS.phone, height: 844 });
    await signInAsDemo(page, "Admin");
  });

  test("dashboard", async ({ page }, testInfo) => {
    await expect(page.getByText("Northwind Support (Demo)").first()).toBeVisible();
    await expect(page.getByText(/Personas \(/)).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, testInfo, "demo-admin-dashboard");
    await screenshot(page, testInfo, "demo-admin-dashboard-390");
    await page.setViewportSize({ width: WIDTHS.desktop, height: 900 });
    await expectNoSidewaysScroll(page);
    await screenshot(page, testInfo, "demo-admin-dashboard-1280");
  });

  test("team report", async ({ page }, testInfo) => {
    await page.goto("/app/reports");
    await expect(page.getByRole("heading", { name: "Team report" })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, testInfo, "demo-admin-report");
    await screenshot(page, testInfo, "demo-admin-report-390");
  });

  test("usage page", async ({ page }, testInfo) => {
    await page.goto("/app/usage");
    await expect(page.getByRole("heading", { name: "Usage & plan" })).toBeVisible();
    await expect(page.getByText("The shared demo")).toBeVisible();
    await expect(page.getByText("Voice minutes this month")).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, testInfo, "demo-admin-usage");
    await screenshot(page, testInfo, "demo-admin-usage-390");
  });

  test("a persona, admin side", async ({ page }, testInfo) => {
    await page.locator('main a[href^="/app/personas/"]:not([href$="/new"])').first().click();
    await page.waitForURL(/\/app\/personas\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, testInfo, "demo-admin-persona");
    await screenshot(page, testInfo, "demo-admin-persona-390");
  });

  test("new persona form (not submitted)", async ({ page }, testInfo) => {
    await page.goto("/app/personas/new");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, testInfo, "demo-admin-new-persona");
    await screenshot(page, testInfo, "demo-admin-new-persona-390");
  });
});

test.describe("demo employee", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: WIDTHS.phone, height: 844 });
    await signInAsDemo(page, "Employee");
  });

  test("dashboard with assignments", async ({ page }, testInfo) => {
    await expect(page.getByText(/Your assignments \(\d+\)/)).toBeVisible();
    await expect(page.locator('main a[href^="/app/personas/"]:not([href$="/new"])').first()).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, testInfo, "demo-employee-dashboard");
    await screenshot(page, testInfo, "demo-employee-dashboard-390");
  });

  test("a persona, employee side (buttons shown, not pressed)", async ({ page }, testInfo) => {
    await page.locator('main a[href^="/app/personas/"]:not([href$="/new"])').first().click();
    await page.waitForURL(/\/app\/personas\/[0-9a-f-]{36}$/);
    // "Practise by text" next to the voice button, or "Start practice" where voice isn't set up (as in CI).
    await expect(page.getByRole("button", { name: /practise by text|start practice/i }).first()).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, testInfo, "demo-employee-persona");
    await screenshot(page, testInfo, "demo-employee-persona-390");
  });

  test("account page with usage card", async ({ page }, testInfo) => {
    await page.goto("/app/account");
    await expect(page.getByText("Your usage")).toBeVisible();
    await expect(page.getByText("Voice today")).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, testInfo, "demo-employee-account");
    await screenshot(page, testInfo, "demo-employee-account-390");
  });
});
