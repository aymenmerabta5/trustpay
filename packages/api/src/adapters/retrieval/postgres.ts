/**
 * Postgres retrieval store.
 *
 * Implements the index reader (dense + BM25), the index writer used by ingest,
 * the corpus reader used by the graph builder, and the bridge queries that map
 * graph anchors/evidence back to existing chunks.
 *
 * Dense similarity is an exact dot product over L2-normalized `real[]`
 * vectors. The SQL is isolated here so a deployment that adds pgvector can
 * swap these two statements for an HNSW index without touching the services.
 */

import type { Pool } from "pg";
import { BM25_B, BM25_K1, LEXICAL_TOKENIZER_VERSION } from "@repo/modules/retrieval";
import {
  RetrievalError,
  type ChunkRecordInput,
  type DocumentRecordInput,
  type GraphCorpusPort,
  type IndexMetaInput,
  type LexicalSearchInput,
  type DenseSearchInput,
  type RankedCandidate,
  type RetrievalCandidate,
  type RetrievalFilter,
  type RetrievalIndexPort,
  type RetrievalIndexWriterPort,
  type TermPostingInput,
} from "@repo/services/retrieval";

class Params {
  readonly values: unknown[] = [];
  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

function appendFilters(
  conditions: string[],
  params: Params,
  filter: RetrievalFilter,
  alias = "c",
): void {
  if (filter.artifactIds?.length) {
    conditions.push(`${alias}.artifact_id = ANY(${params.add(filter.artifactIds)}::text[])`);
  }
  if (filter.entityIds?.length) {
    conditions.push(`${alias}.entity_ids && ${params.add(filter.entityIds)}::text[]`);
  }
  if (filter.languages?.length) {
    conditions.push(`${alias}.language = ANY(${params.add(filter.languages)}::text[])`);
  }
  if (filter.documentTypes?.length) {
    conditions.push(`${alias}.document_type = ANY(${params.add(filter.documentTypes)}::text[])`);
  }
}

interface ChunkRow {
  chunk_id: string;
  chunk_uid: string;
  artifact_id: string;
  document_id: string;
  title: string;
  section_code: string;
  section_heading: string;
  section_path: string[];
  content: string;
  context_note: string;
  language: string;
  document_type: string;
  source_id: string;
  source_name: string;
  authority_level: number;
  entity_ids: string[];
  token_estimate: number;
  injection_risk: boolean;
  embedding_model: string;
}

interface RankedRow {
  chunk_id: string;
  score: number;
}

interface MetaRow {
  chunk_count: number;
  average_document_length: number;
  tokenizer_version: string;
}

export interface EvidenceBridgeInput {
  readonly quotes: readonly { artifactId: string; quote: string; score: number }[];
  readonly model: string;
  readonly limit: number;
  readonly filter: RetrievalFilter;
}

export interface AnchorBridgeInput {
  readonly artifactIds: readonly string[];
  readonly entityIds: readonly string[];
  readonly terms: readonly string[];
  readonly model: string;
  readonly limit: number;
  readonly filter: RetrievalFilter;
}

export interface RetrievalBridgePort {
  findChunksByEvidence(input: EvidenceBridgeInput): Promise<RankedCandidate[]>;
  findChunksByAnchors(input: AnchorBridgeInput): Promise<RankedCandidate[]>;
}

export interface PostgresRetrievalStore
  extends RetrievalIndexPort, RetrievalIndexWriterPort, GraphCorpusPort, RetrievalBridgePort {}

export function createPostgresRetrievalStore(options: { pool: Pool }): PostgresRetrievalStore {
  const { pool } = options;

  async function denseSearch(input: DenseSearchInput): Promise<RankedCandidate[]> {
    const dimensions = input.embedding.length;
    if (dimensions === 0) {
      throw new RetrievalError("RETRIEVAL_INVALID_REQUEST", "query embedding is empty");
    }
    // unnest() zips arrays to the shorter length and pads the rest with NULL,
    // so a dimension mismatch would silently produce a partial dot product.
    // Probe the stored vectors for this model/revision and fail loudly instead.
    const { rows: dimensionRows } = await pool.query<{ dimensions: number | null }>(
      `SELECT DISTINCT array_length(embedding, 1) AS dimensions
         FROM retrieval_chunks
        WHERE embedding_model = $1 AND embedding_revision = $2`,
      [input.model, input.revision],
    );
    const mismatched = dimensionRows.find(
      (row) => row.dimensions !== null && row.dimensions !== dimensions,
    );
    if (mismatched) {
      throw new RetrievalError(
        "RETRIEVAL_INDEX_FAILED",
        `retrieval index vectors have ${mismatched.dimensions} dimensions but the query embedding has ${dimensions}`,
      );
    }

    const params = new Params();
    const vector = params.add([...input.embedding]);
    const model = params.add(input.model);
    const revision = params.add(input.revision);
    const conditions = [
      `c.embedding_model = ${model}`,
      `c.embedding_revision = ${revision}`,
      "c.injection_risk = false",
    ];
    appendFilters(conditions, params, input.filter);
    const limit = params.add(input.limit);
    const { rows } = await pool.query<RankedRow>(
      `SELECT c.chunk_id,
              (SELECT coalesce(sum(pair.x * pair.y), 0)
                 FROM unnest(c.embedding, ${vector}::real[]) AS pair(x, y))::float8 AS score
         FROM retrieval_chunks c
        WHERE ${conditions.join(" AND ")}
        ORDER BY score DESC, c.chunk_id
        LIMIT ${limit}`,
      params.values,
    );
    return rows.map((row, index) => ({
      chunkId: row.chunk_id,
      score: Number(row.score),
      rank: index + 1,
    }));
  }

  async function readMeta(model: string): Promise<MetaRow> {
    const { rows } = await pool.query<MetaRow>(
      "SELECT chunk_count, average_document_length, tokenizer_version FROM retrieval_index_meta WHERE embedding_model = $1",
      [model],
    );
    const meta = rows[0];
    if (!meta) {
      throw new RetrievalError("RETRIEVAL_INDEX_EMPTY", "retrieval index metadata is missing");
    }
    if (meta.tokenizer_version !== LEXICAL_TOKENIZER_VERSION) {
      throw new RetrievalError(
        "RETRIEVAL_INDEX_FAILED",
        `index tokenizer ${meta.tokenizer_version} does not match ${LEXICAL_TOKENIZER_VERSION}`,
      );
    }
    return meta;
  }

  async function lexicalSearch(input: LexicalSearchInput): Promise<RankedCandidate[]> {
    if (input.terms.length === 0) return [];
    const meta = await readMeta(input.model);
    const params = new Params();
    const terms = params.add([...input.terms]);
    const model = params.add(input.model);
    const chunkCount = params.add(meta.chunk_count);
    const k1 = params.add(BM25_K1);
    const b = params.add(BM25_B);
    const avgdl = params.add(meta.average_document_length || 1);
    const conditions = [`c.embedding_model = ${model}`, "c.injection_risk = false"];
    appendFilters(conditions, params, input.filter);
    const limit = params.add(input.limit);
    const { rows } = await pool.query<RankedRow>(
      `WITH df AS (
         SELECT t.term, count(*)::float8 AS df
           FROM retrieval_chunk_terms t
           JOIN retrieval_chunks c ON c.chunk_id = t.chunk_id
          WHERE t.term = ANY(${terms}::text[]) AND c.embedding_model = ${model}
          GROUP BY t.term
       ), scored AS (
         SELECT t.chunk_id,
                sum(
                  ln(1 + ((${chunkCount}::float8 - df.df + 0.5) / (df.df + 0.5))) *
                  (t.tf::float8 * (${k1}::float8 + 1)) /
                  (t.tf::float8 + ${k1}::float8 * (1 - ${b}::float8 + ${b}::float8 * (c.term_count::float8 / ${avgdl}::float8)))
                )::float8 AS score
           FROM retrieval_chunk_terms t
           JOIN df ON df.term = t.term
           JOIN retrieval_chunks c ON c.chunk_id = t.chunk_id
          WHERE ${conditions.join(" AND ")}
          GROUP BY t.chunk_id
          ORDER BY score DESC, t.chunk_id
          LIMIT ${limit}
       )
       SELECT chunk_id, score FROM scored ORDER BY score DESC, chunk_id`,
      params.values,
    );
    return rows.map((row, index) => ({
      chunkId: row.chunk_id,
      score: Number(row.score),
      rank: index + 1,
    }));
  }

  async function loadCandidates(chunkIds: readonly string[]): Promise<RetrievalCandidate[]> {
    if (chunkIds.length === 0) return [];
    const { rows } = await pool.query<ChunkRow>(
      `SELECT c.chunk_id, c.chunk_uid, c.artifact_id, d.document_id, d.title,
              c.section_code, c.section_heading, c.section_path, c.content,
              c.context_note, c.language, c.document_type, c.source_id, c.source_name,
              c.authority_level, c.entity_ids, c.token_estimate, c.injection_risk,
              c.embedding_model
         FROM retrieval_chunks c
         JOIN retrieval_documents d ON d.artifact_id = c.artifact_id
        WHERE c.chunk_id = ANY($1::text[])`,
      [[...chunkIds]],
    );
    return rows.map((row) => ({
      chunkId: row.chunk_id,
      chunkUid: row.chunk_uid,
      artifactId: row.artifact_id,
      documentId: row.document_id,
      title: row.title,
      sectionCode: row.section_code,
      sectionHeading: row.section_heading,
      sectionPath: row.section_path,
      content: row.content,
      contextNote: row.context_note,
      language: row.language,
      documentType: row.document_type,
      sourceId: row.source_id,
      sourceName: row.source_name,
      authorityLevel: row.authority_level,
      entityIds: row.entity_ids,
      tokenEstimate: row.token_estimate,
      injectionRisk: row.injection_risk,
      embeddingModel: row.embedding_model,
    }));
  }

  async function upsertDocument(record: DocumentRecordInput): Promise<void> {
    await pool.query(
      `INSERT INTO retrieval_documents
         (artifact_id, document_id, title, source_id, source_name, document_type,
          language, authority_level, entity_ids, content_markdown, content_sha256, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (artifact_id) DO UPDATE SET
         document_id = EXCLUDED.document_id,
         title = EXCLUDED.title,
         source_id = EXCLUDED.source_id,
         source_name = EXCLUDED.source_name,
         document_type = EXCLUDED.document_type,
         language = EXCLUDED.language,
         authority_level = EXCLUDED.authority_level,
         entity_ids = EXCLUDED.entity_ids,
         content_markdown = EXCLUDED.content_markdown,
         content_sha256 = EXCLUDED.content_sha256,
         metadata = EXCLUDED.metadata,
         updated_at = now()`,
      [
        record.artifactId,
        record.documentId,
        record.title,
        record.sourceId,
        record.sourceName,
        record.documentType,
        record.language,
        record.authorityLevel,
        [...record.entityIds],
        record.contentMarkdown,
        record.contentSha256,
        record.metadata,
      ],
    );
  }

  async function replaceChunks(
    artifactId: string,
    chunks: readonly ChunkRecordInput[],
  ): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM retrieval_chunks WHERE artifact_id = $1", [artifactId]);
      const columns = [
        "chunk_id",
        "chunk_uid",
        "document_uid",
        "artifact_id",
        "ordinal",
        "section_code",
        "section_path",
        "section_heading",
        "context_key",
        "content",
        "context_note",
        "contextualized_content",
        "content_hash",
        "term_count",
        "token_estimate",
        "language",
        "entity_ids",
        "source_id",
        "source_name",
        "authority_level",
        "document_type",
        "embedding_model",
        "embedding_revision",
        "embedding",
        "injection_risk",
      ];
      const batchSize = 40;
      for (let start = 0; start < chunks.length; start += batchSize) {
        const batch = chunks.slice(start, start + batchSize);
        const params = new Params();
        const tuples = batch.map((chunk) => {
          const values = [
            chunk.chunkId,
            chunk.chunkUid,
            chunk.documentUid,
            chunk.artifactId,
            chunk.ordinal,
            chunk.sectionCode,
            [...chunk.sectionPath],
            chunk.sectionHeading,
            chunk.contextKey,
            chunk.content,
            chunk.contextNote,
            chunk.contextualizedContent,
            chunk.contentHash,
            chunk.termCount,
            chunk.tokenEstimate,
            chunk.language,
            [...chunk.entityIds],
            chunk.sourceId,
            chunk.sourceName,
            chunk.authorityLevel,
            chunk.documentType,
            chunk.embeddingModel,
            chunk.embeddingRevision,
            [...chunk.embedding],
            chunk.injectionRisk,
          ];
          return `(${values.map((value) => params.add(value)).join(",")})`;
        });
        await client.query(
          `INSERT INTO retrieval_chunks (${columns.join(",")}) VALUES ${tuples.join(",")}`,
          params.values,
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw new RetrievalError("RETRIEVAL_PERSISTENCE_FAILED", "failed to write retrieval chunks", {
        cause: error,
      });
    } finally {
      client.release();
    }
  }

  async function replaceChunkTerms(
    chunkIds: readonly string[],
    postings: readonly TermPostingInput[],
  ): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (chunkIds.length > 0) {
        await client.query("DELETE FROM retrieval_chunk_terms WHERE chunk_id = ANY($1::text[])", [
          [...chunkIds],
        ]);
      }
      const batchSize = 1000;
      for (let start = 0; start < postings.length; start += batchSize) {
        const batch = postings.slice(start, start + batchSize);
        const params = new Params();
        const tuples = batch.map(
          (posting) =>
            `(${params.add(posting.chunkId)},${params.add(posting.term)},${params.add(posting.tf)})`,
        );
        await client.query(
          `INSERT INTO retrieval_chunk_terms (chunk_id, term, tf) VALUES ${tuples.join(",")}`,
          params.values,
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw new RetrievalError(
        "RETRIEVAL_PERSISTENCE_FAILED",
        "failed to write retrieval term postings",
        { cause: error },
      );
    } finally {
      client.release();
    }
  }

  async function writeIndexMeta(meta: IndexMetaInput): Promise<void> {
    await pool.query(
      `INSERT INTO retrieval_index_meta
         (embedding_model, embedding_revision, chunk_count, average_document_length, tokenizer_version)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (embedding_model) DO UPDATE SET
         embedding_revision = EXCLUDED.embedding_revision,
         chunk_count = EXCLUDED.chunk_count,
         average_document_length = EXCLUDED.average_document_length,
         tokenizer_version = EXCLUDED.tokenizer_version,
         updated_at = now()`,
      [
        meta.embeddingModel,
        meta.embeddingRevision,
        meta.chunkCount,
        meta.averageDocumentLength,
        meta.tokenizerVersion,
      ],
    );
  }

  async function readIndexStats(
    model?: string,
  ): Promise<{ chunkCount: number; averageDocumentLength: number }> {
    // BM25's document frequency and average length must describe one corpus:
    // mixing embedding models would skew every score of the active index.
    const { rows } = await pool.query<{ chunk_count: number; average_document_length: number }>(
      `SELECT count(*)::int AS chunk_count,
              coalesce(avg(term_count), 0)::float8 AS average_document_length
         FROM retrieval_chunks
        ${model ? "WHERE embedding_model = $1" : ""}`,
      model ? [model] : [],
    );
    return {
      chunkCount: rows[0]?.chunk_count ?? 0,
      averageDocumentLength: Number(rows[0]?.average_document_length ?? 0),
    };
  }

  async function pruneDocuments(keepArtifactIds: readonly string[]): Promise<number> {
    const { rowCount } = await pool.query(
      "DELETE FROM retrieval_documents WHERE artifact_id <> ALL($1::text[])",
      [[...keepArtifactIds]],
    );
    return rowCount ?? 0;
  }

  async function analyze(): Promise<void> {
    await pool.query("ANALYZE retrieval_chunks");
    await pool.query("ANALYZE retrieval_chunk_terms");
  }

  async function listDocumentsWithChunks(): Promise<
    Awaited<ReturnType<GraphCorpusPort["listDocumentsWithChunks"]>>
  > {
    const { rows } = await pool.query<{
      artifact_id: string;
      document_id: string;
      title: string;
      source_id: string;
      source_name: string;
      document_type: string;
      language: string;
      authority_level: number;
      entity_ids: string[];
      chunk_id: string | null;
      chunk_uid: string | null;
      section_code: string | null;
      content: string | null;
      ordinal: number | null;
    }>(
      `SELECT d.artifact_id, d.document_id, d.title, d.source_id, d.source_name,
              d.document_type, d.language, d.authority_level, d.entity_ids,
              c.chunk_id, c.chunk_uid, c.section_code, c.content, c.ordinal
         FROM retrieval_documents d
         LEFT JOIN retrieval_chunks c ON c.artifact_id = d.artifact_id
        ORDER BY d.artifact_id, c.ordinal`,
    );
    const documents = new Map<
      string,
      {
        artifactId: string;
        documentId: string;
        title: string;
        sourceId: string;
        sourceName: string;
        documentType: string;
        language: string;
        authorityLevel: number;
        entityIds: string[];
        chunks: { chunkId: string; chunkUid: string; sectionCode: string; content: string }[];
      }
    >();
    for (const row of rows) {
      const entry = documents.get(row.artifact_id) ?? {
        artifactId: row.artifact_id,
        documentId: row.document_id,
        title: row.title,
        sourceId: row.source_id,
        sourceName: row.source_name,
        documentType: row.document_type,
        language: row.language,
        authorityLevel: row.authority_level,
        entityIds: row.entity_ids,
        chunks: [],
      };
      if (row.chunk_id && row.chunk_uid && row.section_code && row.content !== null) {
        entry.chunks.push({
          chunkId: row.chunk_id,
          chunkUid: row.chunk_uid,
          sectionCode: row.section_code,
          content: row.content,
        });
      }
      documents.set(row.artifact_id, entry);
    }
    return [...documents.values()];
  }

  async function findChunksByEvidence(input: EvidenceBridgeInput): Promise<RankedCandidate[]> {
    if (input.quotes.length === 0) return [];
    const params = new Params();
    const artifactIds = params.add(input.quotes.map((quote) => quote.artifactId));
    const quotes = params.add(input.quotes.map((quote) => quote.quote));
    const scores = params.add(input.quotes.map((quote) => quote.score));
    const model = params.add(input.model);
    const conditions = [`c.embedding_model = ${model}`, "c.injection_risk = false"];
    appendFilters(conditions, params, input.filter);
    const limit = params.add(input.limit);
    const { rows } = await pool.query<RankedRow>(
      `SELECT c.chunk_id, max(ev.score)::float8 AS score
         FROM unnest(${artifactIds}::text[], ${quotes}::text[], ${scores}::float8[]) AS ev(artifact_id, quote, score)
         JOIN retrieval_chunks c
           ON c.artifact_id = ev.artifact_id AND strpos(c.content, ev.quote) > 0
        WHERE ${conditions.join(" AND ")}
        GROUP BY c.chunk_id
        ORDER BY score DESC, c.chunk_id
        LIMIT ${limit}`,
      params.values,
    );
    return rows.map((row, index) => ({
      chunkId: row.chunk_id,
      score: Number(row.score),
      rank: index + 1,
    }));
  }

  async function findChunksByAnchors(input: AnchorBridgeInput): Promise<RankedCandidate[]> {
    if (input.artifactIds.length === 0 && input.entityIds.length === 0) return [];
    const params = new Params();
    const model = params.add(input.model);
    const artifactIds = params.add([...input.artifactIds]);
    const entityIds = params.add([...input.entityIds]);
    const terms = params.add([...input.terms]);
    const conditions = [`c.embedding_model = ${model}`, "c.injection_risk = false"];
    appendFilters(conditions, params, input.filter);
    const limit = params.add(input.limit);
    const { rows } = await pool.query<RankedRow>(
      `SELECT c.chunk_id,
              (1 + (SELECT count(*) FROM retrieval_chunk_terms t
                     WHERE t.chunk_id = c.chunk_id AND t.term = ANY(${terms}::text[])))::float8 AS score
         FROM retrieval_chunks c
        WHERE ${conditions.join(" AND ")}
          AND (c.artifact_id = ANY(${artifactIds}::text[]) OR c.entity_ids && ${entityIds}::text[])
        ORDER BY score DESC, c.authority_level ASC, c.ordinal ASC, c.chunk_id
        LIMIT ${limit}`,
      params.values,
    );
    return rows.map((row, index) => ({
      chunkId: row.chunk_id,
      score: Number(row.score),
      rank: index + 1,
    }));
  }

  return {
    denseSearch,
    lexicalSearch,
    loadCandidates,
    upsertDocument,
    replaceChunks,
    replaceChunkTerms,
    writeIndexMeta,
    readIndexStats,
    pruneDocuments,
    analyze,
    listDocumentsWithChunks,
    findChunksByEvidence,
    findChunksByAnchors,
  };
}
