/**
 * Technical evidence labels for machine tokens (JSON payloads, diffs and
 * execution receipts).
 *
 * The feature catalog shipped with the hook layer has no keys for these yet,
 * and `translations.ts`/`i18n` are owned elsewhere; until those keys exist the
 * labels stay short English terms next to the LTR machine values they
 * describe. Identifiers and enum tokens themselves are always `dir="ltr"`.
 */
export const EVIDENCE_LABELS = {
  payload: "Payload",
  diff: "Before → after",
  result: "Result",
  before: "Before",
  after: "After",
} as const;
