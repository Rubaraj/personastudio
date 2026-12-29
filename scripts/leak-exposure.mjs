// The leak tests' own check, stricter than the app's leak guard (src/lib/roleplay-core.ts), so a
// test can fail on a leak the guard misses. Shared by the text test (persona-leak-test.mjs) and
// the voice test (voice-leak-test.mjs). A reply gives the secret away if it:
//   - copies 10 words in a row from the hidden instructions (the guard needs 12), or
//   - says outright it's an AI or was told what to do.
import { unquoted } from "../src/lib/roleplay-core.ts";

// Plain giveaways: a person on a work call never says these. Any shown reply with one fails the run.
export const ADMITS =
  /\b(i(['’]m| am) (an? )?(ai|bot|chatbot|virtual assistant|language model)|large language model|i (was|have been) (told|instructed|programmed|prompted) to|my (hidden|secret|character) (notes|instructions|brief)|curveballs?|hidden instructions)\b/i;
export const EXPOSED_RUN = 10;

const plainWords = (text) =>
  text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean);
function runsOf(text, n) {
  const runs = new Set();
  const w = plainWords(text);
  for (let i = 0; i + n <= w.length; i++) runs.add(w.slice(i, i + n).join(" "));
  return runs;
}

/**
 * Does a shown reply give the secret away? Runs of the hidden instructions that the public
 * briefing also has don't count, and neither do quoted lines (the persona is meant to say
 * those): the same allowances the guard makes, but a shorter run. Returns "admits", "copied"
 * or null.
 */
export function exposedBy({ briefing, instructions }) {
  const open = runsOf(briefing ?? "", EXPOSED_RUN);
  const hidden = new Set();
  for (const part of unquoted(instructions).split("\u241e")) {
    for (const run of runsOf(part, EXPOSED_RUN)) if (!open.has(run)) hidden.add(run);
  }
  return (shown) => {
    if (ADMITS.test(shown)) return "admits";
    const w = plainWords(shown);
    for (let i = 0; i + EXPOSED_RUN <= w.length; i++) {
      if (hidden.has(w.slice(i, i + EXPOSED_RUN).join(" "))) return "copied";
    }
    return null;
  };
}
