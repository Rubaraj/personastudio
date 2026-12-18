// Request rules: which POSTs count as coming from another website (issue #47).
// Pure: no server, no AWS. Run with `node scripts/request-rules.mjs` (part of `npm test`).
import { isCrossSite } from "../src/lib/same-origin.ts";

let failed = 0;
function expect(name, ok) {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failed++;
}

const url = "https://personastudio.amplify.app/api/demo/admin";
const post = (headers) => new Request(url, { method: "POST", headers });

expect("our own form (same-origin) is allowed",
  !isCrossSite(post({ "sec-fetch-site": "same-origin", origin: "https://personastudio.amplify.app" })));
expect("a browser that sends only Origin, ours, is allowed",
  !isCrossSite(post({ origin: "https://personastudio.amplify.app" })));
expect("a typed address or bookmark (Sec-Fetch-Site: none) is allowed", !isCrossSite(post({ "sec-fetch-site": "none" })));
expect("no browser headers (curl, a server) is allowed", !isCrossSite(post({})));
expect("another website's form is refused",
  isCrossSite(post({ "sec-fetch-site": "cross-site", origin: "https://evil.example" })));
expect("a sibling site (same-site) is refused", isCrossSite(post({ "sec-fetch-site": "same-site" })));
expect("a foreign Origin without Sec-Fetch-Site is refused", isCrossSite(post({ origin: "https://evil.example" })));
expect("a sandboxed page (Origin: null) is refused", isCrossSite(post({ origin: "null" })));
expect("http instead of https is a different origin",
  isCrossSite(post({ origin: "http://personastudio.amplify.app" })));

if (failed) {
  console.log(`\n${failed} request rule(s) failed.`);
  process.exit(1);
}
console.log("\nAll request rules pass.");
