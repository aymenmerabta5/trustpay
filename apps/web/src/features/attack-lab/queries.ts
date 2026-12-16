"use client";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthScope,
  queryAuthScopeSignature,
  resolveRpcError,
  type QueryAuthScope,
} from "@/lib/query-client";
import type { LabDefense, LabRun, LabRunEvent, LabScenario } from "./model";
import type { TierShowcase } from "./tier-model";

export type LabScope = QueryAuthScope;

function scopedKey(queryClient: QueryClient, parts: readonly string[]) {
  const scope = currentQueryAuthScope(queryClient);
  return scope
    ? authScopedQueryKey(scope, ["attack-lab", ...parts])
    : (["auth", "anonymous", "attack-lab", ...parts] as const);
}

function enabledFor(queryClient: QueryClient): boolean {
  return currentQueryAuthScope(queryClient) !== null;
}

export async function fetchLabScenarios(): Promise<{ items: LabScenario[] }> {
  return await orpcClient.lab.listScenarios({});
}

export function useLabScenarios() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["scenarios"]),
    queryFn: fetchLabScenarios,
    enabled: enabledFor(queryClient),
  });
}

export async function fetchLabDefenses(): Promise<{ items: LabDefense[] }> {
  return await orpcClient.lab.getDefenses({});
}

export function useLabDefenses() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["defenses"]),
    queryFn: fetchLabDefenses,
    enabled: enabledFor(queryClient),
  });
}

export async function fetchLabRuns(): Promise<{ items: LabRun[]; nextCursor: string | null }> {
  return await orpcClient.lab.listRuns({ limit: 10 });
}

export function useLabRuns() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["runs"]),
    queryFn: fetchLabRuns,
    enabled: enabledFor(queryClient),
  });
}

export async function fetchLabRunEvents(runId: string): Promise<LabRunEvent[]> {
  const items: LabRunEvent[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const result: { items: LabRunEvent[]; nextCursor: string | null } =
      await orpcClient.lab.listRunEvents({ runId, limit: 100, cursor });
    items.push(...result.items);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return items;
}

export function useLabRunEvents(runId: string | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["events", runId ?? ""]),
    queryFn: () => fetchLabRunEvents(runId ?? ""),
    enabled: enabledFor(queryClient) && runId !== null && runId.length > 0,
  });
}

export async function invalidateLabQueries(queryClient: QueryClient): Promise<void> {
  const keys = [["scenarios"], ["defenses"], ["runs"], ["events"], ["tier-showcase"]] as const;
  await Promise.all(
    keys.map((parts) =>
      queryClient.invalidateQueries({ queryKey: scopedKey(queryClient, [...parts]) }),
    ),
  );
}

export function labScopeSignature(scope: LabScope | null): string {
  return queryAuthScopeSignature(scope);
}

export function useInvalidateLabQueries(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await invalidateLabQueries(queryClient);
  };
}

export async function fetchLatestTierShowcase(): Promise<TierShowcase | null> {
  const result = await orpcClient.lab.getLatestTierShowcase({});
  return (result.showcase as TierShowcase | null) ?? null;
}

export function useLatestTierShowcase() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["tier-showcase"]),
    queryFn: fetchLatestTierShowcase,
    enabled: enabledFor(queryClient),
  });
}

/** Writes a fresh showcase report and refreshes the notification bell. */
export function useTierShowcaseCacheSync() {
  const queryClient = useQueryClient();
  return async (showcase: TierShowcase): Promise<void> => {
    const key = scopedKey(queryClient, ["tier-showcase"]);
    // An in-flight refetch would resolve with the older report and overwrite
    // the run we just completed, so cancel it before writing the cache.
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData(key, showcase);
    const scope = currentQueryAuthScope(queryClient);
    if (!scope) return;
    await queryClient.invalidateQueries({
      queryKey: authScopedQueryKey(scope, ["notifications", "inbox"]),
    });
  };
}

/**
 * Optimistically flips one scenario's defense flag in the cached defenses
 * page so the card reacts immediately; the mutation's invalidation reconciles
 * with the server (and rolls this back on failure).
 */
export function setLabDefenseCache(
  queryClient: QueryClient,
  scenario: string,
  defenseEnabled: boolean,
): void {
  const key = scopedKey(queryClient, ["defenses"]);
  queryClient.setQueryData<{ items: LabDefense[] }>(key, (current) => {
    if (!current) return current;
    return {
      items: current.items.map((item) =>
        item.scenario === scenario ? { ...item, defenseEnabled } : item,
      ),
    };
  });
}

/** Machine error code from an RPC failure (for i18n mapping in hooks). */
export function labErrorCode(error: unknown): string {
  return resolveRpcError(error)?.applicationCode ?? "";
}
