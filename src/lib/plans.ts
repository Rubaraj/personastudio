// Wording for a company's plan limits. No server imports, so the unit tests can load it.

/** "4 of 5 people", or "4 people" when the plan has no limit. */
export function limitText(used: number, max: number | null, one: string, many: string): string {
  const noun = (max ?? used) === 1 ? one : many;
  return max === null ? `${used} ${used === 1 ? one : many}` : `${used} of ${max} ${noun}`;
}

/** At or over the plan's limit (never with no limit). */
export function isFull(used: number, max: number | null): boolean {
  return max !== null && used >= max;
}

/** Whole minutes for a number of seconds used (rounded), or left (rounded down). */
export const usedMinutes = (seconds: number) => Math.round(Math.max(0, seconds) / 60);
export const leftMinutes = (seconds: number) => Math.floor(Math.max(0, seconds) / 60);

/** "4 of 10 minutes", "1 of 10 minutes", or "4 minutes" with no monthly limit. */
export function minutesText(usedSeconds: number, allowanceMinutes: number | null): string {
  const used = usedMinutes(usedSeconds);
  if (allowanceMinutes === null) return `${used} ${used === 1 ? "minute" : "minutes"}`;
  return `${used} of ${allowanceMinutes} ${allowanceMinutes === 1 ? "minute" : "minutes"}`;
}

/** When monthly minutes start again: the 1st of next month (UTC), as "Jan 1". */
export function resetText(now: Date): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return next.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * A heads-up before voice minutes run out: once fewer than 5 minutes, or less than one full
 * call, are left. Null when there's plenty, or none at all (the page says so separately).
 */
export function lowMinutesText(secondsLeft: number, callMinutes: number, scope: "day" | "month"): string | null {
  if (secondsLeft < 60 || secondsLeft >= Math.max(5, callMinutes) * 60) return null;
  const left = leftMinutes(secondsLeft);
  return `${left} voice ${left === 1 ? "minute" : "minutes"} left ${scope === "month" ? "this month" : "today"}.`;
}
