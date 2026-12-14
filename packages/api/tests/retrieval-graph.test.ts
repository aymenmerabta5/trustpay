import { describe, expect, test } from "bun:test";
import { GRAPH_PUBLISHED_RECORD, GRAPH_SCHEMA_VERSION } from "@repo/modules/retrieval";
import type { RetrievalConfig } from "../src/adapters/retrieval/config";
import { createNeo4jGraphRetrieval } from "../src/adapters/retrieval/graph";
import type { Neo4jHttpClient } from "../src/adapters/retrieval/neo4j-http";
import type { RetrievalBridgePort } from "../src/adapters/retrieval/postgres";

const graphConfig: RetrievalConfig["graph"] = {
  enabled: true,
  url: "http://127.0.0.1:7474",
  database: "neo4j",
  username: "neo4j",
  password: "test-only-password",
  timeoutMs: 1_000,
  entityLimit: 5,
  neighborLimit: 3,
  evidenceLimit: 10,
  candidateLimit: 10,
};

function entity(id: string, artifactIds: string[], aliasKeys: string[]) {
  return {
    candidateClusterId: id,
    label: id,
    aliases: aliasKeys,
    aliasKeys,
    artifactIds,
    ...GRAPH_PUBLISHED_RECORD,
    schemaVersion: GRAPH_SCHEMA_VERSION,
  };
}

interface Call {
  readonly statement: string;
  readonly parameters: Record<string, unknown>;
}

describe("neo4j graph retrieval", () => {
  test("limits seed entities before expansion and anchors on expanded entity ids", async () => {
    const calls: Call[] = [];
    const client = {
      async run(statement: string, parameters: Record<string, unknown> = {}) {
        calls.push({ statement, parameters });
        if (statement.includes("OPTIONAL MATCH")) {
          return [
            {
              seed: entity("product:wallet", ["kb_wallet"], ["wallet"]),
              neighbors: [entity("capability:topups", ["kb_wallet"], ["top up"])],
            },
          ];
        }
        if (statement.includes("GraphBuild")) return [{ buildId: "kgb_test" }];
        return [];
      },
    } as unknown as Neo4jHttpClient;

    let anchorInput: Parameters<RetrievalBridgePort["findChunksByAnchors"]>[0] | null = null;
    const bridge: RetrievalBridgePort = {
      async findChunksByEvidence() {
        return [];
      },
      async findChunksByAnchors(input) {
        anchorInput = input;
        return [{ chunkId: "kb_wallet#wallet#0", score: 2, rank: 1 }];
      },
    };

    const graph = createNeo4jGraphRetrieval({
      client,
      bridge,
      embeddingModel: "test-embedding",
      config: graphConfig,
    });
    const outcome = await graph.search({
      query: "wallet top up",
      terms: ["wallet", "top"],
      limit: 5,
      filter: {},
    });

    const entityCall = calls.find((call) => call.statement.includes("OPTIONAL MATCH"));
    expect(entityCall).toBeDefined();
    const statement = entityCall!.statement;
    const limitAt = statement.indexOf("LIMIT $entityLimit");
    expect(limitAt).toBeGreaterThan(-1);
    expect(limitAt).toBeLessThan(statement.indexOf("OPTIONAL MATCH"));
    expect(entityCall!.parameters.entityLimit).toBe(5);

    expect(anchorInput).not.toBeNull();
    expect(anchorInput!.entityIds).toEqual(["product:wallet", "capability:topups"]);
    expect(anchorInput!.artifactIds).toEqual(["kb_wallet"]);

    expect(outcome.candidates.map((candidate) => candidate.chunkId)).toEqual([
      "kb_wallet#wallet#0",
    ]);
    expect(outcome.buildId).toBe("kgb_test");
  });
});
