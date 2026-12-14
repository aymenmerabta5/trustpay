/**
 * Lexical analysis shared by the BM25 index writer and the query reader.
 *
 * Both sides must run the exact same analyzer or the postings will never
 * match. `LEXICAL_TOKENIZER_VERSION` is persisted in `retrieval_index_meta`
 * so a stale index is refused instead of silently scoring zero.
 */

export const LEXICAL_TOKENIZER_VERSION = "lexical-fold-v1";

const ARABIC_DIACRITICS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g;
const COMBINING_MARKS = /[\u0300-\u036f]/g;

const STOPWORDS = new Set([
  // English
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "has",
  "have",
  "how",
  "in",
  "is",
  "it",
  "its",
  "me",
  "my",
  "of",
  "on",
  "or",
  "should",
  "that",
  "the",
  "this",
  "to",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "would",
  // French
  "au",
  "aux",
  "avec",
  "ce",
  "ces",
  "dans",
  "de",
  "des",
  "du",
  "elle",
  "en",
  "est",
  "et",
  "eu",
  "il",
  "je",
  "la",
  "le",
  "les",
  "leur",
  "mais",
  "me",
  "mes",
  "moi",
  "mon",
  "ne",
  "nos",
  "notre",
  "nous",
  "on",
  "ou",
  "par",
  "pas",
  "pour",
  "que",
  "quel",
  "quelle",
  "qui",
  "sa",
  "se",
  "ses",
  "son",
  "sur",
  "ta",
  "te",
  "tes",
  "toi",
  "ton",
  "tu",
  "un",
  "une",
  "vos",
  "votre",
  "vous",
  "y",
  // Arabic function words
  "في",
  "من",
  "على",
  "الى",
  "إلى",
  "عن",
  "مع",
  "هذا",
  "هذه",
  "ذلك",
  "التي",
  "الذي",
  "ما",
  "لا",
  "هل",
  "ثم",
  "او",
  "أو",
  "و",
  "يا",
]);

/**
 * Case/diacritic folding used by both lexical indexing and entity matching.
 * Latin accents are stripped, Arabic harakat and tatweel removed, and the
 * common alef/ya variants unified so `أحمد` and `احمد` match.
 */
export function foldText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(COMBINING_MARKS, "")
    .replace(ARABIC_DIACRITICS, "")
    .replace(/\u0640/g, "")
    .replace(/[\u0622\u0623\u0625]/g, "\u0627")
    .replace(/\u0649/g, "\u064a")
    .toLowerCase();
}

/** All tokens of a text, in order, duplicates kept (term frequency). */
export function tokenizeForLexical(text: string): string[] {
  const folded = foldText(text);
  const tokens: string[] = [];
  for (const match of folded.matchAll(/[\p{L}\p{N}]+/gu)) {
    const token = match[0];
    if (token.length < 2 && !/\d/.test(token)) continue;
    tokens.push(token);
  }
  return tokens;
}

/** Distinct meaningful query terms, order preserved, capped. */
export function queryTerms(query: string, maxTerms = 32): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const token of tokenizeForLexical(query)) {
    if (STOPWORDS.has(token) || seen.has(token)) continue;
    seen.add(token);
    terms.push(token);
    if (terms.length >= maxTerms) break;
  }
  return terms;
}

/** Index terms of a document: stopwords removed, duplicates kept. */
export function indexTerms(text: string): string[] {
  return tokenizeForLexical(text).filter((token) => !STOPWORDS.has(token));
}

export function termFrequency(tokens: readonly string[]): Map<string, number> {
  const frequencies = new Map<string, number>();
  for (const token of tokens) {
    frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  }
  return frequencies;
}

export function isStopword(token: string): boolean {
  return STOPWORDS.has(token);
}
