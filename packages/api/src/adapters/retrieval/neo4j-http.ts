/**
 * Minimal Neo4j HTTP client.
 *
 * Talks to the public transactional endpoint (`/db/<database>/tx/commit`) with
 * Basic auth, so the app needs no Bolt driver dependency. Every statement is
 * parameterized; nothing user-supplied is interpolated into Cypher.
 */

import type { RetrievalConfig } from "./config";

export interface Neo4jHttpConfig {
  readonly url: string;
  readonly database: string;
  readonly username: string;
  readonly password: string;
  readonly timeoutMs?: number;
}

interface Neo4jResponse {
  results?: { columns: string[]; data: { row: unknown[] }[] }[];
  errors?: { code: string; message: string }[];
}

export class Neo4jHttpError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "Neo4jHttpError";
    this.code = code;
  }
}

export function neo4jConfigFromEnv(config: RetrievalConfig["graph"]): Neo4jHttpConfig | null {
  // `enabled` is false when credentials are missing or RETRIEVAL_GRAPH_ENABLED=false.
  if (!config.enabled || !config.url || !config.username || !config.password) return null;
  return {
    url: config.url.replace(/\/+$/, ""),
    database: config.database,
    username: config.username,
    password: config.password,
    timeoutMs: config.timeoutMs,
  };
}

export class Neo4jHttpClient {
  private readonly endpoint: string;
  private readonly authorization: string;
  private readonly timeoutMs?: number;

  constructor(config: Neo4jHttpConfig) {
    this.endpoint = `${config.url.replace(/\/+$/, "")}/db/${encodeURIComponent(config.database)}/tx/commit`;
    this.authorization = `Basic ${Buffer.from(`${config.username}:${config.password}`).toString("base64")}`;
    this.timeoutMs = config.timeoutMs;
  }

  async run<T>(statement: string, parameters: Record<string, unknown> = {}): Promise<T[]> {
    const signals: AbortSignal[] = [];
    if (this.timeoutMs) signals.push(AbortSignal.timeout(this.timeoutMs));
    const response = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json;charset=UTF-8",
        authorization: this.authorization,
      },
      body: JSON.stringify({ statements: [{ statement, parameters }] }),
      signal: signals.length > 0 ? AbortSignal.any(signals) : undefined,
    });
    if (!response.ok) {
      throw new Neo4jHttpError(
        "NEO4J_HTTP_ERROR",
        `Neo4j request failed: ${response.status} ${(await response.text().catch(() => "")).slice(0, 200)}`,
      );
    }
    const json = (await response.json()) as Neo4jResponse;
    const error = json.errors?.[0];
    if (error) throw new Neo4jHttpError(error.code, error.message);
    const result = json.results?.[0];
    if (!result) return [];
    return result.data.map((entry) => {
      const record: Record<string, unknown> = {};
      result.columns.forEach((column, index) => {
        record[column] = entry.row[index];
      });
      return record as T;
    });
  }
}
