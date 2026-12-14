import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { isGraphConfigured, readRetrievalConfig } from "../src/adapters/retrieval/config";
import { neo4jConfigFromEnv } from "../src/adapters/retrieval/neo4j-http";

const MANAGED_ENV = [
  "NEO4J_HTTP_URL",
  "NEO4J_USER",
  "NEO4J_PASSWORD",
  "NEO4J_DATABASE",
  "RETRIEVAL_GRAPH_ENABLED",
  "RETRIEVAL_REQUIRE_RERANK",
] as const;

let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = {};
  for (const name of MANAGED_ENV) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
});

afterEach(() => {
  for (const name of MANAGED_ENV) {
    const value = saved[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function configureGraph(): void {
  process.env.NEO4J_HTTP_URL = "http://127.0.0.1:7474";
  process.env.NEO4J_USER = "neo4j";
  process.env.NEO4J_PASSWORD = "test-only-password";
}

describe("retrieval config", () => {
  test("the graph arm is disabled without Neo4j credentials", () => {
    const config = readRetrievalConfig();
    expect(config.graph.enabled).toBe(false);
    expect(isGraphConfigured(config)).toBe(false);
    expect(neo4jConfigFromEnv(config.graph)).toBeNull();
  });

  test("credentials enable the graph arm", () => {
    configureGraph();
    const config = readRetrievalConfig();
    expect(config.graph.enabled).toBe(true);
    expect(isGraphConfigured(config)).toBe(true);
    expect(neo4jConfigFromEnv(config.graph)).not.toBeNull();
  });

  test("RETRIEVAL_GRAPH_ENABLED=false disables a configured graph", () => {
    configureGraph();
    process.env.RETRIEVAL_GRAPH_ENABLED = "false";
    const config = readRetrievalConfig();
    expect(config.graph.enabled).toBe(false);
    expect(isGraphConfigured(config)).toBe(false);
    expect(neo4jConfigFromEnv(config.graph)).toBeNull();
  });

  test("RETRIEVAL_REQUIRE_RERANK is read from the environment", () => {
    expect(readRetrievalConfig().requireRerank).toBe(false);
    process.env.RETRIEVAL_REQUIRE_RERANK = "true";
    expect(readRetrievalConfig().requireRerank).toBe(true);
  });
});
