import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Whether a request carries the expected secret in a header. Compared in constant time
 * (hashing first makes both sides the same length). False if either side is missing.
 */
export function hasSecretHeader(request: Request, header: string, expected: string | undefined) {
  const given = request.headers.get(header);
  if (!expected || !given) return false;
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
