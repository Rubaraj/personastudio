import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";

// Shared pieces for the browser tests.
//
// The tripwire (the guardrail the owner asked for): every request a test's browser makes passes
// through guard() first.
//  - Both projects: anything under /api/practice/ or /api/relay/ (AI replies, voice) is blocked.
//  - The live project (preview and production): only GET and HEAD go through, plus the demo
//    sign-in POST. Any form save, AI call, voice start or sign-out is blocked.
// A blocked request is aborted and the test fails, so a mistake can't spend AI tokens, use the
// demo's daily budget, or change data on a deployed site.

export const WIDTHS = { phoneSmall: 320, phone: 390, desktop: 1280 } as const;

const DEMO_SIGN_IN = /^\/api\/demo\/(admin|employee)$/;
const AI_AND_VOICE = /^\/api\/(practice|relay)\//;

type Guarded = { blocked: string[]; requests: number; pages: number };

async function guard(context: BrowserContext, live: boolean, sink: Guarded) {
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const readOnly = method === "GET" || method === "HEAD";
    sink.requests += 1;
    if (request.resourceType() === "document") sink.pages += 1;
    const allowed = !AI_AND_VOICE.test(url.pathname) && (!live || readOnly || DEMO_SIGN_IN.test(url.pathname));
    if (allowed) return route.continue();
    sink.blocked.push(`${method} ${url.pathname}`);
    return route.abort("blockedbyclient");
  });
}

const isLive = (testInfo: TestInfo) => testInfo.project.name === "live";

export const test = base.extend<{ guarded: Guarded; context: BrowserContext }>({
  // Every test ends by checking the tripwire never fired, and reports how many requests it made.
  guarded: async ({}, provide, testInfo) => {
    const sink: Guarded = { blocked: [], requests: 0, pages: 0 };
    await provide(sink);
    console.log(`[requests] ${testInfo.title}: ${sink.pages} page loads, ${sink.requests} requests in all`);
    expect(sink.blocked, "requests the tripwire blocked").toEqual([]);
  },
  context: async ({ context, guarded }, provide, testInfo) => {
    await guard(context, isLive(testInfo), guarded);
    await provide(context);
  },
});

/** A second browser (for example the employee joining by invite), behind the same tripwire. */
export async function guardedContext(browser: Browser, testInfo: TestInfo, guarded: Guarded, options = {}) {
  const context = await browser.newContext({ ...testInfo.project.use, ...options });
  await guard(context, isLive(testInfo), guarded);
  return context;
}

/** Fails if the page scrolls sideways at the current width. */
export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the screen").toBeLessThanOrEqual(0);
}

/** Accessibility scan: fails on serious or critical problems; every finding is attached to the report. */
export async function expectAccessible(page: Page, testInfo: TestInfo, name: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const findings = results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    where: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
  }));
  if (findings.length) {
    await testInfo.attach(`axe-${name}.json`, { body: JSON.stringify(findings, null, 2), contentType: "application/json" });
  }
  const serious = findings.filter((f) => f.impact === "serious" || f.impact === "critical");
  expect(serious, `serious accessibility problems on ${name}`).toEqual([]);
}

/** Full-page screenshot kept with the run (useful for the README too). */
export async function screenshot(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
}

/** Signs in with the landing page's demo button (a POST the tripwire allows). */
export async function signInAsDemo(page: Page, role: "Admin" | "Employee") {
  await page.goto("/");
  await page.getByRole("button", { name: `Try as ${role}` }).first().click();
  await page.waitForURL("**/app");
}

export { expect };
