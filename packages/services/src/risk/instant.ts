// Canonical timestamp parsing for the risk modules.
//
// ECMAScript parses a zone-less ISO string ("2026-06-15T12:00:00") as
// *host-local* time, so a 7-day trust window or a maturity boundary would
// change with the server timezone. The dataset and the API use naive local
// timestamps, so this helper reads a zone-less value as UTC - the same rule
// `velocity-windows.ts` applies - and rejects anything unparseable.
//
// Pure module: no server-only, DB or network imports.

const NAIVE_ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?)?$/;

/** Parse a Date or ISO-8601 string; zone-less strings are treated as UTC. */
export function parseInstant(value: Date | string): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new RangeError("Invalid date");
    return new Date(value.getTime());
  }
  if (typeof value !== "string" || value.trim() === "") {
    throw new RangeError("Invalid timestamp");
  }
  const trimmed = value.trim();
  const candidate = NAIVE_ISO.test(trimmed) ? `${trimmed.replace(" ", "T")}Z` : trimmed;
  const ms = Date.parse(candidate);
  if (!Number.isFinite(ms)) throw new RangeError(`Invalid timestamp: ${value}`);
  return new Date(ms);
}

/** Whole days between two instants (floored, never negative for past dates). */
export function ageInDays(then: Date | string, now: Date | string): number {
  const delta = parseInstant(now).getTime() - parseInstant(then).getTime();
  return Math.floor(delta / 86_400_000);
}
