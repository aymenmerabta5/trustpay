import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope } from "@/lib/query-client";

export function useDashboardIdentity() {
  const { data: session, isPending, error } = authClient.useSession();
  return { user: session?.user, isPending, error };
}

export type DashboardActivity = Awaited<ReturnType<typeof orpcClient.payments.wallet.getActivity>>;

/**
 * Wallet activity for the dashboard chart. Uses the same auth-scoped key shape
 * as the wallet feature so both surfaces share one cache entry once the wallet
 * slice grows its own activity hook.
 */
export function useDashboardActivity(days: number, currency?: string) {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, ["wallet", "activity", String(days), currency ?? ""])
      : (["auth", "anonymous", "wallet", "activity", String(days), currency ?? ""] as const),
    queryFn: () => orpcClient.payments.wallet.getActivity({ days, currency }),
    enabled: scope !== null,
  });
}
