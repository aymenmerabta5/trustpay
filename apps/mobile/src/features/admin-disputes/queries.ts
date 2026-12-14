import { useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

export function useAdminDisputesQuery() {
  return useQuery(
    orpc.payments.disputes.listDisputes.queryOptions({ input: { limit: 50, role: "all" } }),
  );
}

export function useAdminDisputeQuery(disputeId: string) {
  return useQuery(
    orpc.payments.disputes.getDispute.queryOptions({
      input: { disputeId },
      enabled: disputeId.length > 0,
    }),
  );
}

export function useAdminDisputeEventsQuery(disputeId: string) {
  return useQuery(
    orpc.payments.disputes.listDisputeEvents.queryOptions({
      input: { disputeId, limit: 100 },
      enabled: disputeId.length > 0,
    }),
  );
}

export function useInvalidateAdminDisputes(): () => Promise<void> {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({
        queryKey: orpc.payments.disputes.listDisputes.key({ type: "query" }),
      }),
      client.invalidateQueries({
        queryKey: orpc.payments.disputes.getDispute.key({ type: "query" }),
      }),
      client.invalidateQueries({
        queryKey: orpc.payments.disputes.listDisputeEvents.key({ type: "query" }),
      }),
    ]);
  };
}
