import { expect, expectAccessible, expectNoSidewaysScroll, screenshot, test, WIDTHS } from "../support/fixtures";

// The pages anyone can open, at a small phone, a phone and a desktop width:
// nothing wider than the screen, the main heading and button visible, and no serious
// accessibility problems. Desktop is also checked in dark mode.
const PAGES = [
  { path: "/", name: "landing", heading: /rehearse/i, button: { role: "link" as const, name: /try the live demo/i } },
  { path: "/pricing", name: "pricing", heading: /./, button: { role: "link" as const, name: /start free/i } },
  { path: "/signin", name: "signin", heading: /sign in/i, button: { role: "button" as const, name: /^sign in$/i } },
  { path: "/signup", name: "signup", heading: /create your company/i, button: { role: "button" as const, name: /create account/i } },
  { path: "/forgot-password", name: "forgot-password", heading: /password/i, button: { role: "button" as const, name: /send|reset/i } },
];

for (const p of PAGES) {
  for (const [label, width] of Object.entries(WIDTHS)) {
    test(`${p.name} at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(p.path);
      await expect(page.getByRole("heading", { level: 1 }).or(page.getByRole("heading", { name: p.heading })).first()).toBeVisible();
      await expect(page.getByRole(p.button.role, { name: p.button.name }).first()).toBeVisible();
      await expectNoSidewaysScroll(page);
      await expectAccessible(page, testInfo, `${p.name}-${label}`);
      await screenshot(page, testInfo, `${p.name}-${width}`);
    });
  }

  test(`${p.name} in dark mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: WIDTHS.desktop, height: 800 });
    await page.goto(p.path);
    await expect(page.getByRole(p.button.role, { name: p.button.name }).first()).toBeVisible();
    await expectAccessible(page, testInfo, `${p.name}-dark`);
    await screenshot(page, testInfo, `${p.name}-dark`);
  });
}
