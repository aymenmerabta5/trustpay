import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope } from "@/lib/query-client";
import type { RiskChallenge } from "./types";

/** Remote read for one step-up challenge intent (owner-scoped). */

export async function getRiskChallenge(challengeId: string): Promise<RiskChallenge> {
  return orpcClient.payments.risk.getChallenge({ challengeId });
}

export function riskChallengeQueryKey(challengeId: string) {
  return ["risk", "challenge", challengeId] as const;
}

export function scopedRiskChallengeQueryKey(queryClient: QueryClient, challengeId: string) {
  const scope = currentQueryAuthScope(queryClient);
  return scope
    ? authScopedQueryKey(scope, [...riskChallengeQueryKey(challengeId)])
    : ["auth", "anonymous", "risk", "challenge", challengeId];
}

export function useRiskChallenge(challengeId: string) {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scopedRiskChallengeQueryKey(queryClient, challengeId),
    queryFn: () => getRiskChallenge(challengeId),
    enabled: scope !== null && challengeId.length > 0,
    retry: false,
  });
}

export async function invalidateRiskChallenge(
  queryClient: QueryClient,
  challengeId: string,
): Promise<void> {
  await queryClient.invalidateQueries({
    queryKey: scopedRiskChallengeQueryKey(queryClient, challengeId),
  });
}

export function useInvalidateRiskChallenge(challengeId: string) {
  const queryClient = useQueryClient();
  return async (): Promise<void> => {
    await invalidateRiskChallenge(queryClient, challengeId);
  };
}
