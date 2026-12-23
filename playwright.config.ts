import { defineConfig, devices } from "@playwright/test";

// Browser tests. Two projects:
//  - pr:   every pull request, against the throwaway local stack GitHub starts (no AWS at all).
//          Locally: run `aws amplifygen3 local run`, then `npm run test:e2e`.
//  - live: a short read-only check of a deployed site (LIVE_URL), behind the tripwire in
//          e2e/support/fixtures.ts. See .github/workflows/live-check.yml.
// One browser, one page at a time, on purpose: the live check must stay as light as one visitor.
export default defineConfig({
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  expect: { timeout: 15_000 },
  use: {
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "pr",
      testDir: "e2e/pr",
      // The local stack runs Next in dev mode: a page's first visit compiles it, which can be slow.
      timeout: 120_000,
      retries: 0,
      use: { baseURL: process.env.E2E_URL ?? "http://localhost:3000", navigationTimeout: 90_000 },
    },
    {
      name: "live",
      testDir: "e2e/live",
      timeout: 45_000,
      retries: 1,
      use: { baseURL: process.env.LIVE_URL },
    },
  ],
});
