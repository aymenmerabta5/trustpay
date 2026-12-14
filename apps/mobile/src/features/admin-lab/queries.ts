import { useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

export function useLabScenarios() {
  return useQuery(orpc.lab.listScenarios.queryOptions({ input: {} }));
}

export function useLabDefenses() {
  return useQuery(orpc.lab.getDefenses.queryOptions({ input: {} }));
}

export function useLabRuns() {
  return useQuery(orpc.lab.listRuns.queryOptions({ input: { limit: 10 } }));
}

export function useLabRunEvents(runId: string | null) {
  return useQuery(
    orpc.lab.listRunEvents.queryOptions({
      input: { runId: runId ?? "", limit: 100 },
      enabled: runId !== null && runId.length > 0,
    }),
  );
}

export function useInvalidateLabQueries(): () => Promise<void> {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: orpc.lab.listScenarios.key({ type: "query" }) }),
      client.invalidateQueries({ queryKey: orpc.lab.getDefenses.key({ type: "query" }) }),
      client.invalidateQueries({ queryKey: orpc.lab.listRuns.key({ type: "query" }) }),
      client.invalidateQueries({ queryKey: orpc.lab.listRunEvents.key({ type: "query" }) }),
    ]);
  };
}
