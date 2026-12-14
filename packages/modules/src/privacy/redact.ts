/**
 * Deterministic redaction of customer-sensitive values in free text.
 *
 * The redactor is pure: the same input always produces the same output,
 * findings carry counts but never the matched value, and every matcher is
 * created per call so no regular-expression state leaks between requests.
 * Arabic-Indic, Extended Arabic-Indic and fullwidth digits are folded to
 * ASCII only for matching; the original span is what gets replaced.
 */

export type SensitiveFindingKind = "card" | "iban" | "cvv" | "password" | "secret";

export interface SensitiveFinding {
  kind: SensitiveFindingKind;
  count: number;
}

export interface RedactedText {
  text: string;
  findings: SensitiveFinding[];
}

interface Span {
  readonly start: number;
  readonly end: number;
  readonly kind: SensitiveFindingKind;
  readonly replacement: string;
}

const FINDING_ORDER: readonly SensitiveFindingKind[] = [
  "card",
  "cvv",
  "iban",
  "password",
  "secret",
];

const CARD_REPLACEMENT = "[REDACTED_CARD]";
const IBAN_REPLACEMENT = "[REDACTED_IBAN]";
const CVV_REPLACEMENT = "[REDACTED_CVV]";
const PASSWORD_REPLACEMENT = "[REDACTED_PASSWORD]";
const SECRET_REPLACEMENT = "[REDACTED_SECRET]";

const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;
const FULLWIDTH_ZERO = 0xff10;

const CVV_KEYWORD = String.raw`(?:cvv|cvc|cv2|cryptogramme|cryptogram|رمز\s+التحقق)`;
const PASSWORD_KEYWORD = String.raw`(?:password|passwd|pwd|mot\s+de\s+passe|كلمة\s+المرور|كلمة\s+السر)`;

/** Folds digit variants to ASCII without changing the string length. */
function normalizeDigits(input: string): string {
  let normalized = "";
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      normalized += String.fromCharCode(48 + code - ARABIC_INDIC_ZERO);
    } else if (code >= EXTENDED_ARABIC_INDIC_ZERO && code <= EXTENDED_ARABIC_INDIC_ZERO + 9) {
      normalized += String.fromCharCode(48 + code - EXTENDED_ARABIC_INDIC_ZERO);
    } else if (code >= FULLWIDTH_ZERO && code <= FULLWIDTH_ZERO + 9) {
      normalized += String.fromCharCode(48 + code - FULLWIDTH_ZERO);
    } else {
      normalized += input[index];
    }
  }
  return normalized;
}

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let value = digits.charCodeAt(index) - 48;
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0 && sum > 0;
}

function passesIbanCheck(value: string): boolean {
  const compact = value.replace(/ /g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) return false;
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const character of rearranged) {
    const code = character.charCodeAt(0);
    const digits = code >= 65 && code <= 90 ? String(code - 55) : character;
    for (const digit of digits) {
      remainder = (remainder * 10 + (digit.charCodeAt(0) - 48)) % 97;
    }
  }
  return remainder === 1;
}

/** Applies non-overlapping spans from right to left and counts what was redacted. */
function applySpans(
  text: string,
  spans: readonly Span[],
): { text: string; counts: Map<SensitiveFindingKind, number> } {
  const counts = new Map<SensitiveFindingKind, number>();
  if (spans.length === 0) return { text, counts };
  const ordered = [...spans].sort(
    (left, right) => right.start - left.start || right.end - left.end,
  );
  let result = text;
  let boundary = Number.POSITIVE_INFINITY;
  for (const span of ordered) {
    if (span.end > boundary) continue;
    result = result.slice(0, span.start) + span.replacement + result.slice(span.end);
    boundary = span.start;
    counts.set(span.kind, (counts.get(span.kind) ?? 0) + 1);
  }
  return { text: result, counts };
}

function cardSpans(normalized: string): Span[] {
  const spans: Span[] = [];
  for (const match of normalized.matchAll(
    /(?<![\dA-Za-z])(?<!\d[ .-])(?:\d[ .-]?){12,18}\d(?![\dA-Za-z])(?![ .-]\d)/g,
  )) {
    const digits = match[0].replace(/[ .-]/g, "");
    if (!passesLuhn(digits) || new Set(digits).size < 2 || digits.startsWith("0")) continue;
    spans.push({
      start: match.index,
      end: match.index + match[0].length,
      kind: "card",
      replacement: CARD_REPLACEMENT,
    });
  }
  return spans;
}

function ibanSpans(normalized: string): Span[] {
  const spans: Span[] = [];
  for (const match of normalized.matchAll(
    /(?<![A-Za-z0-9])[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}(?![A-Za-z0-9])/gi,
  )) {
    const characters: { readonly value: string; readonly index: number }[] = [];
    for (let offset = 0; offset < match[0].length; offset += 1) {
      const value = match[0][offset];
      if (/[A-Za-z0-9]/.test(value)) {
        characters.push({ value, index: match.index + offset });
      }
    }
    for (let length = Math.min(characters.length, 34); length >= 15; length -= 1) {
      const value = characters
        .slice(0, length)
        .map((character) => character.value)
        .join("");
      if (!passesIbanCheck(value)) continue;
      const last = characters[length - 1];
      spans.push({
        start: match.index,
        end: last.index + 1,
        kind: "iban",
        replacement: IBAN_REPLACEMENT,
      });
      break;
    }
  }
  return spans;
}

function cvvSpans(normalized: string): Span[] {
  const spans: Span[] = [];
  const before = new RegExp(
    String.raw`(?<![A-Za-z0-9])${CVV_KEYWORD}[^0-9A-Za-z]{0,8}(\d{3,4})(?!\d)`,
    "giu",
  );
  for (const match of normalized.matchAll(before)) {
    const digits = match[1];
    const start = match.index + match[0].lastIndexOf(digits);
    spans.push({ start, end: start + digits.length, kind: "cvv", replacement: CVV_REPLACEMENT });
  }
  const after = new RegExp(
    String.raw`(?<![\dA-Za-z])(\d{3,4})[^0-9A-Za-z]{0,8}${CVV_KEYWORD}`,
    "giu",
  );
  for (const match of normalized.matchAll(after)) {
    const digits = match[1];
    spans.push({
      start: match.index,
      end: match.index + digits.length,
      kind: "cvv",
      replacement: CVV_REPLACEMENT,
    });
  }
  return spans;
}

function passwordSpans(normalized: string): Span[] {
  const spans: Span[] = [];
  const pattern = new RegExp(
    String.raw`(?<![A-Za-z])${PASSWORD_KEYWORD}\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)`,
    "giu",
  );
  for (const match of normalized.matchAll(pattern)) {
    const value = match[1];
    const start = match.index + match[0].lastIndexOf(value);
    spans.push({
      start,
      end: start + value.length,
      kind: "password",
      replacement: PASSWORD_REPLACEMENT,
    });
  }
  return spans;
}

function secretSpans(normalized: string): Span[] {
  const spans: Span[] = [];

  for (const match of normalized.matchAll(
    /(?<![A-Za-z0-9])(?:tp_test_|tp_live_|whsec_|sk_|pk_|rk_)[A-Za-z0-9_-]{3,}/g,
  )) {
    spans.push({
      start: match.index,
      end: match.index + match[0].length,
      kind: "secret",
      replacement: SECRET_REPLACEMENT,
    });
  }

  for (const match of normalized.matchAll(/\bBearer\s+([A-Za-z0-9._~+/=-]+)/gi)) {
    const token = match[1];
    const start = match.index + match[0].lastIndexOf(token);
    spans.push({
      start,
      end: start + token.length,
      kind: "secret",
      replacement: SECRET_REPLACEMENT,
    });
  }

  for (const match of normalized.matchAll(
    /\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+={0,2}/g,
  )) {
    spans.push({
      start: match.index,
      end: match.index + match[0].length,
      kind: "secret",
      replacement: SECRET_REPLACEMENT,
    });
  }

  for (const match of normalized.matchAll(
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  )) {
    spans.push({
      start: match.index,
      end: match.index + match[0].length,
      kind: "secret",
      replacement: SECRET_REPLACEMENT,
    });
  }

  return spans;
}

const PASSES: readonly ((normalized: string) => Span[])[] = [
  secretSpans,
  passwordSpans,
  ibanSpans,
  cardSpans,
  cvvSpans,
];

/**
 * Removes card PANs, IBANs, CVVs, password values and credentials from text.
 * Returns the redacted text plus per-kind counts, sorted by kind; the matched
 * values are never exposed.
 */
export function redactSensitiveText(input: string): RedactedText {
  const counts = new Map<SensitiveFindingKind, number>();
  let text = input;
  for (const collect of PASSES) {
    const result = applySpans(text, collect(normalizeDigits(text)));
    text = result.text;
    for (const [kind, count] of result.counts) {
      counts.set(kind, (counts.get(kind) ?? 0) + count);
    }
  }
  return {
    text,
    findings: FINDING_ORDER.flatMap((kind) => {
      const count = counts.get(kind);
      return count === undefined ? [] : [{ kind, count }];
    }),
  };
}
