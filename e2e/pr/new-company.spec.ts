import { randomBytes } from "node:crypto";
import { expect, expectAccessible, expectNoSidewaysScroll, guardedContext, screenshot, test, WIDTHS } from "../support/fixtures";

// A brand-new company on the throwaway local stack: sign up, invite, an employee joins in a
// second browser, then the admin's Usage page and the Account usage card.
// Only runs in the pr project, so nothing here is ever created on a deployed site.

test("sign up, invite an employee, see usage", async ({ page, browser, guarded }, testInfo) => {
  const tag = randomBytes(4).toString("hex");
  const password = randomBytes(18).toString("base64url");
  await page.setViewportSize({ width: WIDTHS.phone, height: 844 });

  // The admin creates the company.
  await page.goto("/signup");
  await page.getByLabel("Your name").filter({ visible: true }).fill("E2E Admin");
  await page.getByLabel("Work email").filter({ visible: true }).fill(`e2e-admin-${tag}@example.com`);
  await page.getByLabel(/^Password/).filter({ visible: true }).fill(password);
  await page.getByLabel("Company name").filter({ visible: true }).fill(`E2E Co ${tag}`);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/app");
  await expect(page.getByText(/1 of 5 people/)).toBeVisible();
  await expect(page.getByText(/Starter plan/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page, testInfo, "new-admin-dashboard");
  await screenshot(page, testInfo, "new-admin-dashboard-390");

  // An invite link, read from the Copy link button.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Create invite link" }).click();
  await page.getByRole("button", { name: "Copy link" }).first().click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/join\/[0-9a-f]{64}$/);

  // The employee joins from a second browser.
  const employee = await guardedContext(browser, testInfo, guarded, { viewport: { width: WIDTHS.phone, height: 844 } });
  const ep = await employee.newPage();
  await ep.goto(new URL(link).pathname);
  await ep.getByLabel("Your name").filter({ visible: true }).fill("E2E Employee");
  await ep.getByLabel("Work email").filter({ visible: true }).fill(`e2e-employee-${tag}@example.com`);
  await ep.getByLabel(/^Password/).filter({ visible: true }).fill(password);
  await ep.getByRole("button", { name: "Create account and join" }).click();
  await ep.waitForURL("**/app");
  await expect(ep.getByText("Your assignments (0)")).toBeVisible();
  await expectAccessible(ep, testInfo, "new-employee-dashboard");
  await screenshot(ep, testInfo, "new-employee-dashboard-390");
  await ep.goto("/app/account");
  await expect(ep.getByText("Your usage")).toBeVisible();
  await expect(ep.getByText(/0 of 10 minutes/)).toBeVisible();
  await employee.close();

  // Back to the admin: two people now, and the Usage page lists both.
  await page.goto("/app/usage");
  await expect(page.getByRole("heading", { name: "Usage & plan" })).toBeVisible();
  await expect(page.getByText("2 of 5 people")).toBeVisible();
  await expect(page.getByText("E2E Employee")).toBeVisible();
  await expect(page.getByRole("button", { name: "Request upgrade" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page, testInfo, "new-admin-usage");
  await screenshot(page, testInfo, "new-admin-usage-390");
});
