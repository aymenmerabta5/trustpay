/**
 * Loads the committed Markdown knowledge corpus into ingest inputs.
 *
 * Front matter is a deliberately small `key: value` subset (no YAML parser
 * dependency):
 *
 *   ---
 *   title: Checkout and payment links
 *   source: trustpay-docs
 *   documentType: knowledge_base
 *   language: en
 *   authorityLevel: 2
 *   entities: product:checkout, capability:refunds
 *   ---
 */

import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import type { IngestDocumentInput } from "@repo/services/retrieval";

interface FrontMatter {
  readonly fields: Record<string, string>;
  readonly body: string;
}

function parseFrontMatter(markdown: string): FrontMatter {
  if (!markdown.startsWith("---")) return { fields: {}, body: markdown };
  const end = markdown.indexOf("\n---", 3);
  if (end === -1) return { fields: {}, body: markdown };
  const header = markdown.slice(3, end).trim();
  const bodyStart = markdown.indexOf("\n", end + 4);
  const body = bodyStart === -1 ? "" : markdown.slice(bodyStart + 1);
  const fields: Record<string, string> = {};
  for (const line of header.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
    if (match) fields[match[1]!] = match[2]!.trim().replace(/^["']|["']$/g, "");
  }
  return { fields, body };
}

async function listMarkdown(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listMarkdown(path)));
    else if (entry.isFile() && extname(entry.name) === ".md") files.push(path);
  }
  return files;
}

function slugArtifactId(relativePath: string): string {
  return `kb_${relativePath
    .replace(/\.md$/i, "")
    .split(/[\\/]/)
    .join("_")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase()}`;
}

export async function loadKnowledgeCorpus(directory: string): Promise<IngestDocumentInput[]> {
  const files = await listMarkdown(directory);
  const documents: IngestDocumentInput[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    const relativePath = relative(directory, file);
    const artifactId = slugArtifactId(relativePath);
    if (seen.has(artifactId)) throw new Error(`duplicate knowledge artifact id: ${artifactId}`);
    seen.add(artifactId);
    const { fields, body } = parseFrontMatter(await readFile(file, "utf8"));
    const authorityLevel = Number(fields.authorityLevel);
    documents.push({
      document: {
        artifactId,
        documentId: relativePath.split("\\").join("/"),
        title: fields.title ?? relativePath.replace(/\.md$/i, ""),
        sourceId: fields.source ?? "trustpay-docs",
        sourceName: fields.sourceName ?? "trustpay documentation",
        documentType: fields.documentType ?? "knowledge_base",
        language: fields.language ?? "en",
        authorityLevel: Number.isFinite(authorityLevel) ? authorityLevel : 3,
        entityIds: (fields.entities ?? "")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
        metadata: { path: relativePath.split("\\").join("/") },
      },
      markdown: body,
    });
  }
  return documents;
}
