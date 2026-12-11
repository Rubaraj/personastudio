// The shared demo company that judges and visitors can try without signing up.
// The demo users' password is a server-side secret (DEMO_PASSWORD), never shipped to the browser.
export const DEMO_COMPANY_NAME = "Northwind Support (Demo)";

export const DEMO_USERS = {
  admin: { email: "personastudio-demo-admin@example.com", name: "Avery (Demo Admin)" },
  employee: { email: "personastudio-demo-employee@example.com", name: "Jordan (Demo Employee)" },
} as const;

export type DemoRole = keyof typeof DEMO_USERS;

export function isDemoRole(value: string): value is DemoRole {
  return value === "admin" || value === "employee";
}
