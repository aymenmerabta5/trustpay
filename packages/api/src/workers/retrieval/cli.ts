/**
 * Retrieval worker CLI.
 *
 *   bun --env-file=.env.local --conditions=react-server \
 *     packages/api/src/workers/retrieval/cli.ts <command> [flags] [query]
 *
 * Commands: ingest, graph:build, graph:apply, graph:verify, search, ask,
 * evaluate, pipeline, status.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { evaluateRetrieval, type GraphEvaluationCase } from "@repo/services/retrieval";
import { createRetrievalRuntime } from "../../adapters/retrieval/runtime";
import { loadKnowledgeCorpus } from "../../adapters/retrieval/knowledge-files";

const VALUE_FLAGS = new Set(["limit", "locale", "file", "k"]);

function parseArgs(argv: readonly string[]): {
  command: string;
  query: string;
  flags: Map<string, string | true>;
} {
  const [command = "status", ...rest] = argv;
  const flags = new Map<string, string | true>();
  const words: string[] = [];
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index]!;
    if (!argument.startsWith("--")) {
      words.push(argument);
      continue;
    }
    const name = argument.slice(2);
    if (VALUE_FLAGS.has(name)) {
      const value = rest[index + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`missing value for --${name}`);
      }
      flags.set(name, value);
      index += 1;
    } else {
      flags.set(name, true);
    }
  }
  return { command, query: words.join(" ").trim(), flags };
}

function print(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

async function main(): Promise<void> {
  const { command, query, flags } = parseArgs(process.argv.slice(2));
  const runtime = createRetrievalRuntime({
    logger: {
      info: (message, meta) => console.error(`[retrieval] ${message}`, meta ?? ""),
      warn: (message, meta) => console.error(`[retrieval] WARN ${message}`, meta ?? ""),
    },
  });

  switch (command) {
    case "ingest": {
      const documents = await loadKnowledgeCorpus(join(runtime.config.knowledgeDir, "trustpay"));
      const report = await runtime.ingest.ingest(documents, { prune: !flags.has("no-prune") });
      print(report);
      return;
    }
    case "graph:build": {
      const { artifact, manifest } = await runtime.knowledgeGraph.build();
      print({
        buildId: manifest.buildId,
        artifactSha256: manifest.artifactSha256,
        counts: manifest.counts,
        warnings: artifact.report.warnings,
      });
      return;
    }
    case "graph:apply": {
      const plan = await runtime.knowledgeGraph.apply({ apply: flags.has("apply") });
      print(plan);
      return;
    }
    case "graph:verify": {
      const report = await runtime.knowledgeGraph.verify();
      print(report);
      if (!report.ok) process.exitCode = 1;
      return;
    }
    case "search":
    case "ask": {
      if (!query) throw new Error(`${command} needs a query`);
      const input = {
        query,
        limit: flags.get("limit") ? Number(flags.get("limit")) : undefined,
        locale: (flags.get("locale") as "en" | "fr" | "ar" | undefined) ?? undefined,
      };
      if (command === "search") {
        print(await runtime.retrieval.search(input));
      } else {
        print(await runtime.retrieval.ask(input));
      }
      return;
    }
    case "evaluate": {
      const file = String(
        flags.get("file") ?? join(runtime.config.knowledgeDir, "eval", "golden.json"),
      );
      const cases = JSON.parse(await readFile(file, "utf8")) as GraphEvaluationCase[];
      const k = Number(flags.get("k") ?? 10);
      const report = await evaluateRetrieval(
        cases,
        async (question) => {
          const result = await runtime.retrieval.search({ query: question, limit: k });
          return {
            chunkIds: result.chunks.map((chunk) => chunk.chunkId),
            abstained: result.chunks.length === 0,
          };
        },
        { k },
      );
      const output = join(runtime.config.artifactDir, "evaluation-report.json");
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
      print({ ...report, output });
      return;
    }
    case "pipeline": {
      const documents = await loadKnowledgeCorpus(join(runtime.config.knowledgeDir, "trustpay"));
      const ingest = await runtime.ingest.ingest(documents, { prune: true });
      const { manifest } = await runtime.knowledgeGraph.build();
      const apply = await runtime.knowledgeGraph.apply({ apply: flags.has("apply-graph") });
      const verify = flags.has("apply-graph") ? await runtime.knowledgeGraph.verify() : null;
      print({ ingest, graphBuildId: manifest.buildId, apply, verify });
      if (verify && !verify.ok) process.exitCode = 1;
      return;
    }
    case "status": {
      const stats = await runtime.store.readIndexStats(runtime.embedding.model);
      print({
        embeddingModel: runtime.embedding.model,
        embeddingRevision: runtime.embedding.revision,
        graphAvailable: runtime.graphAvailable,
        index: stats,
        artifactDir: runtime.config.artifactDir,
      });
      return;
    }
    default:
      throw new Error(`unknown command: ${command}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exitCode = 1;
});
