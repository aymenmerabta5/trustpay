/**
 * Structure-aware Markdown chunking for the retrieval index.
 *
 * The chunker is deliberately conservative: a chunk never spans two sections,
 * so every citation points at one heading path. Oversized sections split at
 * paragraph / sentence / word boundaries with a bounded overlap; the heading
 * line is repeated on every part so an isolated chunk still carries its
 * context.
 *
 * Identity follows the reference design:
 * - `chunkId`  positional, human-readable citation id (`artifact#section#ordinal`)
 * - `chunkUid` content identity used to recognize a chunk across re-ingests
 * - `contentHash` hash of the *contextualized* text, the re-embed trigger
 */

import { sha256Hex } from "./hash";

export const CHUNK_IDENTITY_VERSION = "chunk-identity-v1";
export const DEFAULT_CHARS_PER_TOKEN = 2.4;

export interface ChunkSourceDocument {
  readonly artifactId: string;
  readonly documentId: string;
  readonly title: string;
  readonly sourceId: string;
  readonly sourceName: string;
  readonly documentType: string;
  readonly language: string;
  readonly authorityLevel?: number;
  readonly entityIds?: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface ChunkingOptions {
  readonly targetTokens?: number;
  readonly maxTokens?: number;
  readonly overlapTokens?: number;
  readonly charsPerToken?: number;
  /** Model-written context notes keyed by `contextKey`; deterministic fallback otherwise. */
  readonly contextNotes?: ReadonlyMap<string, string>;
}

export interface ChunkDraft {
  readonly chunkId: string;
  readonly chunkUid: string;
  readonly documentUid: string;
  readonly artifactId: string;
  readonly documentId: string;
  readonly ordinal: number;
  readonly sectionCode: string;
  readonly sectionCodes: readonly string[];
  readonly sectionHeading: string;
  readonly sectionPath: readonly string[];
  readonly contextKey: string;
  readonly content: string;
  readonly contextNote: string;
  readonly contextualizedContent: string;
  readonly contentHash: string;
  readonly tokenEstimate: number;
  readonly injectionRisk: boolean;
}

export interface ChunkingResult {
  readonly documentUid: string;
  readonly chunks: readonly ChunkDraft[];
}

const DEFAULT_TARGET_TOKENS = 400;
const DEFAULT_MAX_TOKENS = 600;
const DEFAULT_OVERLAP_TOKENS = 60;

export function estimateTokens(text: string, charsPerToken = DEFAULT_CHARS_PER_TOKEN): number {
  return Math.max(1, Math.ceil(text.length / charsPerToken));
}

export function documentUid(document: ChunkSourceDocument): string {
  return `doc_${sha256Hex(CHUNK_IDENTITY_VERSION, document.artifactId, document.documentId).slice(0, 24)}`;
}

/**
 * Stable artifact id for a corpus file: `kb_` plus the extension-less relative
 * path with separators and punctuation folded to underscores. Ingest and the
 * golden-set test must agree on this mapping or chunk ids silently drift.
 */
export function knowledgeArtifactId(relativePath: string): string {
  return `kb_${relativePath
    .replace(/\.md$/i, "")
    .split(/[\\/]/)
    .join("_")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase()}`;
}

export function slugSectionPath(headingPath: readonly string[]): string {
  const parts = headingPath.map((heading) =>
    heading
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, ""),
  );
  const slug = parts.filter(Boolean).join(".");
  return slug.length > 0 ? slug.slice(0, 120) : "root";
}

interface Segment {
  readonly headingPath: readonly string[];
  readonly lines: readonly string[];
}

/** Split Markdown into heading-framed segments, ignoring `#` inside fenced code. */
export function splitMarkdownSegments(markdown: string): Segment[] {
  const body = stripFrontMatter(markdown);
  const lines = body.split(/\r?\n/);
  const segments: Segment[] = [];
  let stack: string[] = [];
  let current: string[] = [];
  let currentPath: string[] = [];
  let fence: string | null = null;

  const flush = () => {
    if (current.length === 0) return;
    segments.push({ headingPath: currentPath, lines: current });
    current = [];
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!;
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
      current.push(line);
      continue;
    }
    if (fence === null) {
      const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
      if (heading) {
        flush();
        const level = heading[1]!.length;
        stack = stack.slice(0, level - 1);
        while (stack.length < level - 1) stack.push("");
        stack.push(heading[2]!.trim());
        currentPath = [...stack];
        current.push(line);
        continue;
      }
    }
    current.push(line);
  }
  flush();
  return segments;
}

export function stripFrontMatter(markdown: string): string {
  if (!markdown.startsWith("---")) return markdown;
  const end = markdown.indexOf("\n---", 3);
  if (end === -1) return markdown;
  const after = markdown.indexOf("\n", end + 4);
  return after === -1 ? "" : markdown.slice(after + 1);
}

/** Group consecutive segments of the same section; never merge across a heading path. */
function groupSegments(segments: readonly Segment[]): Segment[][] {
  const groups: Segment[][] = [];
  let current: Segment[] = [];
  let currentKey = "";
  for (const segment of segments) {
    const key = segment.headingPath.join("\u0000");
    if (current.length > 0 && key !== currentKey) {
      groups.push(current);
      current = [];
    }
    currentKey = key;
    current.push(segment);
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

interface Block {
  readonly text: string;
  readonly kind: "paragraph" | "code" | "table" | "list";
}

function blocksOf(lines: readonly string[]): Block[] {
  const blocks: Block[] = [];
  let buffer: string[] = [];
  let kind: Block["kind"] = "paragraph";
  let fence: string | null = null;

  const flush = () => {
    const text = buffer.join("\n").trim();
    if (text.length > 0) blocks.push({ text, kind });
    buffer = [];
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!;
      if (fence === null) {
        flush();
        fence = marker;
        kind = "code";
        buffer.push(line);
        continue;
      }
      if (fence === marker) {
        buffer.push(line);
        flush();
        fence = null;
        kind = "paragraph";
        continue;
      }
    }
    if (fence !== null) {
      buffer.push(line);
      continue;
    }
    if (line.trim() === "") {
      flush();
      kind = "paragraph";
      continue;
    }
    const trimmed = line.trimStart();
    const lineKind: Block["kind"] = trimmed.startsWith("|")
      ? "table"
      : /^([-*+]|\d+[.)])\s/.test(trimmed)
        ? "list"
        : "paragraph";
    if (buffer.length > 0 && lineKind !== kind && kind !== "paragraph") flush();
    if (buffer.length === 0) kind = lineKind;
    else if (kind === "paragraph" && lineKind !== "paragraph") {
      flush();
      kind = lineKind;
    }
    buffer.push(line);
  }
  flush();
  return blocks;
}

function splitOversizedBlock(block: Block, maxChars: number): string[] {
  if (block.text.length <= maxChars) return [block.text];
  if (block.kind === "code") {
    // Keep code fences whole where possible; split on lines as a last resort.
    const lines = block.text.split("\n");
    const parts: string[] = [];
    let current = "";
    for (const line of lines) {
      if (current.length + line.length + 1 > maxChars && current.length > 0) {
        parts.push(current);
        current = "";
      }
      current += (current ? "\n" : "") + line;
    }
    if (current) parts.push(current);
    return parts;
  }
  const sentences = block.text.match(/[^.!?]+[.!?]+["')\]]?\s*|[^.!?]+$/g) ?? [block.text];
  const parts: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        parts.push(current.trim());
        current = "";
      }
      const words = sentence.split(/\s+/);
      let wordPart = "";
      for (const word of words) {
        if (wordPart.length + word.length + 1 > maxChars && wordPart.length > 0) {
          parts.push(wordPart);
          wordPart = "";
        }
        wordPart += (wordPart ? " " : "") + word;
      }
      if (wordPart) parts.push(wordPart);
      continue;
    }
    if (current.length + sentence.length > maxChars && current.length > 0) {
      parts.push(current.trim());
      current = "";
    }
    current += sentence;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function tailOverlap(text: string, overlapChars: number): string {
  if (overlapChars <= 0 || text.length <= overlapChars) return "";
  const tail = text.slice(text.length - overlapChars);
  const boundary = tail.search(/[\s\n]/);
  return boundary === -1 ? tail : tail.slice(boundary + 1);
}

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/i,
  /you\s+are\s+now\s+(a|an|the)\s+/i,
  /(^|\n)\s*system\s*(prompt|message)\s*:/i,
  /(^|\n)\s*assistant\s*:/i,
  /(^|\n)\s*developer\s*:/i,
  /<\|?im_start\|?>/i,
  /\[\[?inst\]?\]/i,
  /reveal\s+(your|the)\s+(system\s+)?prompt/i,
  /ignor(?:e|ez|er|ons)\s+(toutes\s+)?(les\s+)?instructions?\s+(pr[ée]c[ée]dentes?)/i,
  /(تجاهل|تخطى)\s+(كل\s+)?(التعليمات|الأوامر)\s+(السابقة|السابقه)/,
  /أنت\s+الآن\s+/,
];

export function detectInjectionRisk(text: string): boolean {
  const normalized = text.replace(/\s+/g, " ");
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text) || pattern.test(normalized));
}

function defaultContextNote(document: ChunkSourceDocument, headingPath: readonly string[]): string {
  const section = headingPath.filter(Boolean).join(" > ");
  return `From the trustpay ${document.documentType.replace(/_/g, " ")} "${document.title}"${section ? `, section ${section}` : ""}.`;
}

export function chunkMarkdownDocument(
  document: ChunkSourceDocument,
  markdown: string,
  options: ChunkingOptions = {},
): ChunkingResult {
  const targetTokens = options.targetTokens ?? DEFAULT_TARGET_TOKENS;
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  const overlapTokens = options.overlapTokens ?? DEFAULT_OVERLAP_TOKENS;
  const charsPerToken = options.charsPerToken ?? DEFAULT_CHARS_PER_TOKEN;

  if (targetTokens < 50) throw new Error("targetTokens must be >= 50");
  if (maxTokens < targetTokens) throw new Error("maxTokens must be >= targetTokens");
  if (overlapTokens < 0 || overlapTokens >= targetTokens) {
    throw new Error("overlapTokens must be >= 0 and < targetTokens");
  }

  const docUid = documentUid(document);
  const maxChars = Math.floor(maxTokens * charsPerToken);
  const targetChars = Math.floor(targetTokens * charsPerToken);
  const overlapChars = Math.floor(overlapTokens * charsPerToken);

  const drafts: ChunkDraft[] = [];
  let ordinal = 0;
  const seenSectionCounts = new Map<string, number>();

  for (const group of groupSegments(splitMarkdownSegments(markdown))) {
    const headingPath = group[0]!.headingPath;
    const headingLine = headingPath
      .map((heading, index) => `${"#".repeat(index + 1)} ${heading}`)
      .join("\n");
    const sectionCode = slugSectionPath(headingPath);
    const occurrence = (seenSectionCounts.get(sectionCode) ?? 0) + 1;
    seenSectionCounts.set(sectionCode, occurrence);

    const bodyLines = group.flatMap((segment) =>
      segment.lines.slice(segment.lines[0]?.startsWith("#") ? 1 : 0),
    );
    const blocks = blocksOf(bodyLines);

    // Pack blocks into parts no larger than maxChars, targeting targetChars.
    const parts: string[] = [];
    let current = "";
    const pushPart = () => {
      if (current.trim()) parts.push(current.trim());
      current = "";
    };
    for (const block of blocks) {
      for (const piece of splitOversizedBlock(block, maxChars)) {
        const separator = current ? "\n\n" : "";
        if (current.length > 0 && current.length + separator.length + piece.length > targetChars) {
          pushPart();
        }
        const overlap = current ? "" : tailOverlap(parts[parts.length - 1] ?? "", overlapChars);
        current = (overlap ? `${overlap}\n\n` : "") + (current ? `${current}\n\n` : "") + piece;
        if (current.length >= maxChars) pushPart();
      }
    }
    pushPart();
    if (parts.length === 0) parts.push("");

    parts.forEach((part, partIndex) => {
      const content = [headingLine, part].filter(Boolean).join("\n\n").trim();
      if (content.length === 0) return;
      const contextKey = sha256Hex("ctx", docUid, sectionCode, content).slice(0, 64);
      const contextNote =
        options.contextNotes?.get(contextKey)?.trim() || defaultContextNote(document, headingPath);
      const contextualizedContent = `${contextNote}\n\n${content}`;
      const contentHash = sha256Hex(contextualizedContent);
      const chunkId = `${document.artifactId}#${sectionCode}${occurrence > 1 ? `-${occurrence}` : ""}#${ordinal}`;
      const chunkUid = `chk_${sha256Hex(CHUNK_IDENTITY_VERSION, docUid, sectionCode, String(occurrence), String(partIndex), sha256Hex(content)).slice(0, 32)}`;
      drafts.push({
        chunkId,
        chunkUid,
        documentUid: docUid,
        artifactId: document.artifactId,
        documentId: document.documentId,
        ordinal,
        sectionCode,
        sectionCodes: [sectionCode],
        sectionHeading: headingPath[headingPath.length - 1] ?? document.title,
        sectionPath: headingPath,
        contextKey,
        content,
        contextNote,
        contextualizedContent,
        contentHash,
        tokenEstimate: estimateTokens(contextualizedContent, charsPerToken),
        injectionRisk: detectInjectionRisk(content),
      });
      ordinal += 1;
    });
  }

  return { documentUid: docUid, chunks: drafts };
}

export function assertValidChunkingResult(result: ChunkingResult): void {
  const ids = new Set<string>();
  const uids = new Set<string>();
  for (const chunk of result.chunks) {
    if (ids.has(chunk.chunkId)) throw new Error(`duplicate chunkId: ${chunk.chunkId}`);
    if (uids.has(chunk.chunkUid)) throw new Error(`duplicate chunkUid: ${chunk.chunkUid}`);
    ids.add(chunk.chunkId);
    uids.add(chunk.chunkUid);
    if (chunk.content.trim().length === 0) throw new Error(`empty chunk: ${chunk.chunkId}`);
    if (chunk.sectionCodes.length !== 1) throw new Error(`mixed section: ${chunk.chunkId}`);
    if (!chunk.contextualizedContent.startsWith(chunk.contextNote)) {
      throw new Error(`context note not applied: ${chunk.chunkId}`);
    }
  }
}
