// Runs the app's leak guard over the shared cases in src/lib/leak-cases.json (no AI calls).
// The voice relay checks the same file with pytest, so both guards must agree.
//   node scripts/leak-guard-cases.mjs
import { readFileSync } from "node:fs";
import { leakChecker } from "../src/lib/roleplay-core.ts";

const { persona, cases } = JSON.parse(readFileSync(new URL("../src/lib/leak-cases.json", import.meta.url), "utf8"));
const check = leakChecker(persona);
let failed = 0;
for (const c of cases) {
  const got = check(c.text);
  const ok = got === c.expect;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${String(c.expect).padEnd(19)} ${c.text.slice(0, 70)}${ok ? "" : `  (got ${got})`}`);
}
console.log(`\n${cases.length - failed}/${cases.length} cases passed.`);
process.exitCode = failed ? 1 : 0;
