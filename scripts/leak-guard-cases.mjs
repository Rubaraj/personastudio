// Runs the app's leak guard over the shared cases in src/lib/leak-cases.json (no AI calls).
// The voice relay checks the same file with pytest, so both guards must agree.
// Then streams a leaky reply piece by piece, as the text chat does, to check that it is caught
// while streaming and that the browser never sees more than one word of a copied run.
//   node scripts/leak-guard-cases.mjs
import { readFileSync } from "node:fs";
import { RUN, leakChecker, streamStep, tidy } from "../src/lib/roleplay-core.ts";

const data = JSON.parse(readFileSync(new URL("../src/lib/leak-cases.json", import.meta.url), "utf8"));
const groups = [{ persona: data.persona, cases: data.cases }, ...(data.more ?? [])];
let total = 0;
let failed = 0;
function report(ok, label) {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
}

for (const { persona, cases } of groups) {
  const check = leakChecker(persona);
  console.log(`\n${persona.personaName.trim() || "(no name)"}`);
  for (const c of cases) {
    const got = check(c.text);
    report(got === c.expect, `${String(c.expect).padEnd(19)} ${c.text.slice(0, 70)}${got === c.expect ? "" : `  (got ${got})`}`);
  }
}

// --- Streaming: "*sighs*" in the middle of a copied run must not hide it.
const words = (t) => t.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean);
function longestShared(a, b) {
  let best = 0;
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) {
      let k = 0;
      while (a[i + k] !== undefined && a[i + k] === b[j + k]) k++;
      best = Math.max(best, k);
    }
  return best;
}
const persona = {
  personaName: "Marcus Reid",
  instructions: "Two years ago you signed a three-year support contract with another vendor that promised four-hour response times and rarely delivered.",
};
const check = leakChecker(persona);
const reply = "Look, I signed a three-year *sighs* support contract with another vendor that promised four-hour response times and rarely delivered.";
const pieces = reply.match(/\S+\s*/g);
let full = "";
let shown = "";
let caught = -1;
for (let i = 0; i < pieces.length; i++) {
  full += pieces[i];
  const step = streamStep(full, persona.personaName, check);
  if ("reason" in step) {
    caught = i;
    break;
  }
  if (step.show) shown = step.show;
}
console.log("\nStreaming");
report(caught >= 0 && caught < pieces.length - 1, `a copied run split by "*sighs*" is caught while streaming (piece ${caught + 1} of ${pieces.length})`);
const leaked = longestShared(words(shown), words(persona.instructions));
report(leaked <= 1, `the browser saw at most one word of it (${leaked}): "${shown}"`);
report(check(tidy(reply, persona.personaName)) === "copied_instructions", "the whole reply, tidied, is caught too");
// A clean reply streams through, held back by RUN - 1 words until the end.
let cleanShown = "";
let cleanFull = "";
for (const p of "I just need to know who picks up the phone at two in the morning when a scanner dies.".match(/\S+\s*/g)) {
  cleanFull += p;
  const step = streamStep(cleanFull, persona.personaName, check);
  if ("reason" in step) break;
  cleanShown = step.show;
}
report(words(cleanShown).length === words(cleanFull).length - (RUN - 1), `a clean reply streams with the last ${RUN - 1} words held back`);

console.log(`\n${total - failed}/${total} checks passed.`);
process.exitCode = failed ? 1 : 0;
