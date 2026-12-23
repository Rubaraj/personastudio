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
