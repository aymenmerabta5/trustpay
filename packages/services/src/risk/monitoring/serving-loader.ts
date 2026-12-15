import "server-only";

import type { db as defaultDb } from "@repo/database";
import { loadChampionModel } from "./model-registry";
import {
  normalizeServingThresholds,
  type ServingPolicy,
  type ServingThresholds,
} from "./serving-policy";

type Database = typeof defaultDb;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Transaction;

/**
 * Resolve the policy production must serve for one model family.
 *
 * The champion registry wins over the thresholds compiled into the shipped
 * artifact. A missing champion, or a malformed threshold row, falls back to
 * the shipped policy rather than failing a payment; `source` makes the
 * fallback visible in the persisted policy snapshot.
 */
export async function loadServingPolicy(
  executor: Executor,
  fallback: {
    modelName: string;
    modelVersion: string;
    thresholds: ServingThresholds;
  },
): Promise<ServingPolicy> {
  const champion = await loadChampionModel(executor, fallback.modelName);
  const registryThresholds = normalizeServingThresholds(champion?.thresholds);
  if (!champion || !registryThresholds) {
    return {
      modelName: fallback.modelName,
      modelVersion: fallback.modelVersion,
      artifactHash: null,
      thresholds: fallback.thresholds,
      source: "shipped",
      activatedAt: null,
    };
  }
  return {
    modelName: champion.modelName,
    modelVersion: champion.modelVersion,
    artifactHash: champion.artifactHash,
    thresholds: registryThresholds,
    source: "registry",
    activatedAt: champion.activatedAt,
  };
}
