import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { GraphArtifact, GraphManifest } from "@repo/services/retrieval";
import type { GraphArtifactPort, GraphSeedPort } from "@repo/services/retrieval";

export function createFileGraphArtifactStore(options: {
  readonly directory: string;
  readonly artifactName?: string;
  readonly manifestName?: string;
}): GraphArtifactPort {
  const artifactPath = join(options.directory, options.artifactName ?? "trustpay-graph.json");
  const manifestPath = join(options.directory, options.manifestName ?? "manifest.json");

  return {
    async writeArtifact(artifact: GraphArtifact) {
      await mkdir(dirname(artifactPath), { recursive: true });
      await writeFile(artifactPath, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
    },
    async writeManifest(manifest: GraphManifest) {
      await mkdir(dirname(manifestPath), { recursive: true });
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    },
    async readArtifact() {
      return JSON.parse(await readFile(artifactPath, "utf8")) as GraphArtifact;
    },
    async readManifest() {
      return JSON.parse(await readFile(manifestPath, "utf8")) as GraphManifest;
    },
    async exists() {
      try {
        await access(artifactPath);
        return true;
      } catch {
        return false;
      }
    },
    async readRawArtifact() {
      return readFile(artifactPath, "utf8");
    },
  };
}

export function createFileGraphSeedLoader(path: string): GraphSeedPort {
  return {
    async load() {
      const raw = JSON.parse(await readFile(path, "utf8")) as Awaited<
        ReturnType<GraphSeedPort["load"]>
      >;
      if (!raw || !Array.isArray(raw.entities) || !Array.isArray(raw.relationships)) {
        throw new Error(`graph seed ${path} must contain entities[] and relationships[]`);
      }
      return raw;
    },
  };
}
