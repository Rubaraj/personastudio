// Billing rules (AWS App Monetization): plan names, billing periods, counting each person once, and
// what the Usage page says after checkout. Pure: no server, no AWS. Run with
// `node scripts/billing-rules.mjs` (part of `npm test`).
import {
  PAID_PLANS,
  SEAT_EVENT,
  paidPlanFrom,
  periodKey,
  planForSubscription,
  planFromName,
  returnNotice,
  seatToken,
  seatsToReport,
} from "../src/lib/billing-core.ts";
import { parseAppIdentity } from "../src/lib/monetize.ts";

let failed = 0;
function expect(name, ok) {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failed++;
}
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

// Plans are matched by name, the same names in App Monetization and our database.
expect("plan names map to our plan ids, whatever the case",
  planFromName("Starter") === "starter" && planFromName("TEAM") === "team" && planFromName(" business ") === "business");
expect("a name we don't sell maps to nothing", planFromName("Enterprise") === null && planFromName("") === null && planFromName(undefined) === null);
expect("only Team and Business can be bought from the Usage page",
  PAID_PLANS.join() === "team,business" && paidPlanFrom("team") === "team" && paidPlanFrom("starter") === null && paidPlanFrom("../admin") === null);
expect("every plan bills by the same users event", SEAT_EVENT === "employee_seat");

const names = new Map([["p-start", "Starter"], ["p-team", "Team"], ["p-biz", "Business"], ["p-old", "Legacy"]]);
expect("no subscription means Starter", planForSubscription(null, names) === "starter");
expect("a subscription with no plan (it ended) means Starter", planForSubscription({ subscription: {} }, names) === "starter");
expect("a Team subscription means Team", planForSubscription({ subscription: { planId: "p-team" } }, names) === "team");
expect("a plan we don't recognise changes nothing", planForSubscription({ subscription: { planId: "p-old" } }, names) === null
  && planForSubscription({ subscription: { planId: "p-gone" } }, names) === null);

// Each person counts once per billing period.
const now = new Date("2027-01-10T12:00:00Z");
expect("the period is named by the date it ends", periodKey(new Date("2027-02-03T05:00:00Z"), now) === "2027-02-03");
expect("without an end date, the calendar month names it", periodKey(undefined, now) === "m2027-01" && periodKey(new Date("x"), now) === "m2027-01");
expect("period names fit the database's rule", /^[0-9A-Za-z:._-]{1,64}$/.test(periodKey(undefined, now)) && /^[0-9A-Za-z:._-]{1,64}$/.test(periodKey(now, now)));
const t1 = seatToken("company-a", "user-1", "2027-02-03");
expect("the same person, company and period always give the same token", t1 === seatToken("company-a", "user-1", "2027-02-03"));
expect("a new period, person or company gives a new token",
  t1 !== seatToken("company-a", "user-1", "2027-03-03") && t1 !== seatToken("company-a", "user-2", "2027-02-03") && t1 !== seatToken("company-b", "user-1", "2027-02-03"));
expect("tokens are UUID-shaped", /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(t1));
expect("only people not yet counted this period are counted",
  seatsToReport(["u1", "u2", "u3", "u2", ""], ["u2"]).join() === "u1,u3" && seatsToReport(["u1"], ["u1"]).length === 0);

// After checkout: the return link proves nothing; only the subscription does.
expect("confirmed when the subscription is on the plan bought", returnNotice("success", "team", "team") === "billing_upgraded");
expect("checkout=success alone is not proof", returnNotice("success", "team", "starter") === "billing_processing");
expect("an abandoned or failed checkout says so", returnNotice("incomplete", "team", "starter") === "billing_incomplete");
expect("coming back from the billing page just refreshes", returnNotice(null, null, "team") === "billing_synced");

// The app setting: sandbox or live, from one value, failing closed.
const arn = "arn:aws:appmonetization:us-east-2:123456789012:apps/01a2c3a11e947b8a9a9eb0cd9681a7f1";
expect("the sandbox ARN means sandbox", parseAppIdentity(`${arn}/sandbox`).scope === "sandbox");
expect("the live ARN means live", parseAppIdentity(arn).scope === "live");
expect("a missing, malformed or other-region value is refused",
  throws(() => parseAppIdentity("")) && throws(() => parseAppIdentity("arn:aws:s3:::bucket"))
  && throws(() => parseAppIdentity(arn.replace("us-east-2", "us-west-2"))));

if (failed) {
  console.error(`\n${failed} billing rule(s) failed.`);
  process.exit(1);
}
console.log("\nAll billing rules hold.");
