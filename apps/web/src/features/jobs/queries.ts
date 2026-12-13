import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthGeneration,
  currentQueryAuthScope,
} from "@/lib/query-client";

export function getOwnedJobRun(runId: string) {
  return orpcClient.jobs.getRun({ runId });
}
export function ownedJobRunQueryOptions(queryClient: QueryClient, runId: string) {
  const scope = currentQueryAuthScope(queryClient);
  const generation = currentQueryAuthGeneration(queryClient);
  return {
    queryKey: scope
      ? authScopedQueryKey(scope, ["jobs", "run", runId])
      : ["auth", "anonymous", "jobs", runId],
    queryFn: async () => {
      if (!scope || generation !== currentQueryAuthGeneration(queryClient))
        throw new Error("The job request owner changed");
      const result = await getOwnedJobRun(runId);
      if (generation !== currentQueryAuthGeneration(queryClient))
        throw new Error("The job request owner changed");
      return result;
    },
    // This surface has an explicit lookup action and no collection/list contract.
    enabled: false,
    staleTime: 0,
    retry: false,
  };
}
export function useOwnedJobRun(runId: string) {
  const queryClient = useQueryClient();
  const query = useQuery(ownedJobRunQueryOptions(queryClient, runId));
  return {
    data: query.data,
    error: query.error,
    isFetching: query.isFetching,
    read: (id: string) => queryClient.fetchQuery(ownedJobRunQueryOptions(queryClient, id)),
    accept: (snapshot: Awaited<ReturnType<typeof getOwnedJobRun>>) => {
      queryClient.setQueryData(
        ownedJobRunQueryOptions(queryClient, snapshot.id).queryKey,
        snapshot,
      );
    },
  };
}
