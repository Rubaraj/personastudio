import { expect, expectAccessible, expectNoSidewaysScroll, screenshot, signInAsDemo, test, WIDTHS } from "../support/fixtures";

// The live check: a short, read-only visit to a deployed site (LIVE_URL), as light as one visitor.
// Behind the tripwire in live mode: only page loads (GET/HEAD) and the demo sign-in POST go
// through, so nothing can be saved, no AI is called and the demo's daily budget is untouched.
// Each public page is loaded once and checked at three widths by resizing (no extra loads).

const PUBLIC = [
  { path: "/", name: "landing", button: { role: "link" as const, name: /try the live demo/i } },
  { path: "/pricing", name: "pricing", button: { role: "link" as const, name: /start free/i } },
  { path: "/signin", name: "signin", button: { role: "button" as const, name: /^sign in$/i } },
];

for (const p of PUBLIC) {
  test(`${p.name} at 320, 390 and 1280 px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: WIDTHS.desktop, height: 800 });
    const response = await page.goto(p.path);
    expect(response?.status(), `${p.path} status`).toBeLessThan(400);
    for (const width of [WIDTHS.desktop, WIDTHS.phone, WIDTHS.phoneSmall]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.getByRole(p.button.role, { name: p.button.name }).first()).toBeVisible();
      await expectNoSidewaysScroll(page);
      await expectAccessible(page, testInfo, `${p.name}-${width}`);
      await screenshot(page, testInfo, `${p.name}-${width}`);
    }
  });
}

test("demo admin: dashboard, usage, team report", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: WIDTHS.phone, height: 844 });
  await signInAsDemo(page, "Admin");
  await expect(page.getByText("Northwind Support (Demo)").first()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await screenshot(page, testInfo, "demo-admin-dashboard");

  await page.goto("/app/usage");
  await expect(page.getByRole("heading", { name: "Usage & plan" })).toBeVisible();
  await expect(page.getByText("The shared demo")).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page, testInfo, "demo-admin-usage");

  await page.goto("/app/reports");
  await expect(page.getByRole("heading", { name: "Team report" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page, testInfo, "demo-admin-report");
});

test("demo employee: assignments, a persona, account", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: WIDTHS.phone, height: 844 });
  await signInAsDemo(page, "Employee");
  await expect(page.getByText(/Your assignments \(\d+\)/)).toBeVisible();
  const persona = page.locator('main a[href^="/app/personas/"]').first();
  await expect(persona, "the demo employee has an assignment").toBeVisible();
  await screenshot(page, testInfo, "demo-employee-dashboard");

  await persona.click();
  await page.waitForURL(/\/app\/personas\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /practise by text|start practice|start voice practice/i }).first()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page, testInfo, "demo-employee-persona");

  await page.goto("/app/account");
  await expect(page.getByText("Your usage")).toBeVisible();
  await expectNoSidewaysScroll(page);
});
