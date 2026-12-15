"use client";
import { identityClient } from "@/lib/auth-client";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import {
  authScopedQueryKey,
  currentQueryAuthScope,
  requestQueryAuthScopeRefresh,
} from "@/lib/query-client";
import { useQueryClient } from "@tanstack/react-query";
import { identitySessionsQueryKey, safetyQueryKey } from "./queries";

import { orpc } from "@/lib/orpc";
import { identityFailure, type TwoFactorInput } from "./model";

export function useSettingsIdentityRefresh(): () => void {
  const queryClient = useQueryClient();
  const session = identityClient.useSession();
  return () => {
    void session.refetch();
    const scope = currentQueryAuthScope(queryClient);
    if (!scope) return;
    void queryClient.invalidateQueries({
      queryKey: authScopedQueryKey(scope, orpc.me.queryOptions().queryKey),
    });
  };
}
export function useUpdateProfileMutation() {
  return useAuthOwnedMutation(async (input: { name: string }) => {
    const result = await identityClient.updateProfile(input);
    if (result.error) throw identityFailure(result.error);
  });
}

export function useChangePasswordMutation() {
  const queryClient = useQueryClient();
  return useAuthOwnedMutation(
    async (input: { currentPassword: string; newPassword: string }) => {
      const result = await identityClient.changePassword({ ...input, revokeOtherSessions: true });
      if (result.error) throw identityFailure(result.error);
    },
    {
      onSuccess: async (_data, _input, isCurrent) => {
        if (!isCurrent()) return;
        const scope = currentQueryAuthScope(queryClient);
        if (scope)
          await queryClient.invalidateQueries({ queryKey: identitySessionsQueryKey(scope) });
      },
    },
  );
}
export function useTwoFactorMutation() {
  return useAuthOwnedMutation(async (input: TwoFactorInput) => {
    if (input.kind === "enable") {
      const result = await identityClient.enableTwoFactor({ password: input.password });
      if (result.error || !result.data) throw identityFailure(result.error);
      if (result.data.method !== "totp")
        throw new Error("Two-factor authenticator enrollment is unavailable.");
      return {
        kind: "challenge" as const,
        totpUri: result.data.totpURI,
        backupCodes: result.data.backupCodes,
      };
    }
    const result =
      input.kind === "verify"
        ? await identityClient.verifyTwoFactor({ code: input.code, trustDevice: false })
        : await identityClient.disableTwoFactor({ password: input.password });
    if (result.error) throw identityFailure(result.error);
    return { kind: "complete" as const, enabled: input.kind === "verify" };
  });
}

export function useRevokeSessionMutation() {
  const queryClient = useQueryClient();
  return useAuthOwnedMutation(
    async (input: { sessionId: string } | { others: true }) => {
      if ("others" in input) await orpc.identity.sessions.revokeOthers.call({});
      else await orpc.identity.sessions.revoke.call(input);
    },
    {
      onSuccess: async () => {
        const scope = currentQueryAuthScope(queryClient);
        if (scope)
          await queryClient.invalidateQueries({ queryKey: identitySessionsQueryKey(scope) });
      },
    },
  );
}

// ---------------------------------------------------------------------------
// Safety capability mutations
// ---------------------------------------------------------------------------

function useInvalidateSafety() {
  const queryClient = useQueryClient();
  return async (): Promise<void> => {
    const scope = currentQueryAuthScope(queryClient);
    if (!scope) return;
    await queryClient.invalidateQueries({ queryKey: safetyQueryKey(scope, "overview") });
    await queryClient.invalidateQueries({ queryKey: safetyQueryKey(scope, "trusted-merchants") });
    await queryClient.invalidateQueries({ queryKey: safetyQueryKey(scope, "my-reports") });
  };
}

export function useFreezeAccountMutation() {
  const invalidateSafety = useInvalidateSafety();
  const queryClient = useQueryClient();
  return useAuthOwnedMutation(
    async (input: { reason?: string }) => {
      await orpc.payments.profiles.safety.freezeAccount.call(input);
    },
    {
      onSuccess: async () => {
        await invalidateSafety();
        requestQueryAuthScopeRefresh(queryClient);
      },
    },
  );
}

export function useReportFraudMutation() {
  const invalidateSafety = useInvalidateSafety();
  return useAuthOwnedMutation(
    async (input: { details?: string; receiptReference?: string }) =>
      await orpc.payments.profiles.safety.reportFraud.call(input),
    { onSuccess: invalidateSafety },
  );
}

export function useSetMerchantTrustedMutation() {
  const invalidateSafety = useInvalidateSafety();
  return useAuthOwnedMutation(
    async (input: { merchantId: string; trusted: boolean }) =>
      await orpc.payments.profiles.safety.setMerchantTrusted.call(input),
    { onSuccess: invalidateSafety },
  );
}

export function useVerifyReceiptMutation() {
  return useAuthOwnedMutation(
    async (input: { reference: string }) =>
      await orpc.payments.profiles.safety.verifyReceipt.call(input),
  );
}
