"use client";

import { useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { usePlatformI18n } from "@/lib/i18n";
import { createRiskTranslator, type RiskMessageKey } from "./messages";
import { verifyRiskChallenge } from "./mutations";
import {
  challengeAmount,
  challengeExpiryTime,
  challengeStatusMessageKey,
  isSixDigitCode,
} from "./model";
import { useInvalidateRiskChallenge, useRiskChallenge } from "./queries";

/**
 * Step-up OTP workflow: load the challenge intent, collect the 6-digit
 * code, verify exactly once, then surface the resumed outcome. The server
 * owns consumption semantics (payments.risk.verifyChallenge).
 */
export function useRiskChallengeScreen(challengeId: string) {
  const { locale } = usePlatformI18n();
  const translate = createRiskTranslator(locale);
  const invalidateChallenge = useInvalidateRiskChallenge(challengeId);
  const query = useRiskChallenge(challengeId);
  const [result, setResult] = useState<{
    challengeId: string;
    alreadyConsumed: boolean;
    status: string;
  } | null>(null);
  const [verifiedFor, setVerifiedFor] = useState<string | null>(null);
  const [codeErrorFor, setCodeErrorFor] = useState<string | null>(null);

  const form = useForm({
    defaultValues: { code: "" },
    onSubmit: async ({ value }): Promise<void> => {
      if (!isSixDigitCode(value.code)) {
        setCodeErrorFor(challengeId);
        return;
      }
      setCodeErrorFor(null);
      await mutation.run(value.code.trim());
    },
  });
  const { code } = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (verifyCode: string) => verifyRiskChallenge({ challengeId, code: verifyCode }),
    {
      onSuccess: async (verifyResult, _code, isCurrent) => {
        if (!isCurrent()) return;
        setResult({
          challengeId,
          alreadyConsumed: verifyResult.alreadyConsumed,
          status: verifyResult.status,
        });
        setVerifiedFor(verifyResult.verified || verifyResult.alreadyConsumed ? challengeId : null);
        await invalidateChallenge();
      },
      onError: async (_error, _code, isCurrent) => {
        if (!isCurrent()) return;
        // Refresh the intent so locked/expired/consumed states replace the
        // generic invalid-code message when they apply.
        await invalidateChallenge();
      },
    },
  );

  const challenge = query.data ?? null;
  const currentResult = result?.challengeId === challengeId ? result : null;
  const verified = verifiedFor === challengeId && challengeId.length > 0;
  const codeError = codeErrorFor === challengeId;
  const statusMessageKey: RiskMessageKey | null = currentResult
    ? challengeStatusMessageKey(
        currentResult.status as "pending" | "consumed" | "expired" | "locked",
        currentResult.alreadyConsumed,
      )
    : challenge?.status === "consumed"
      ? "challenge.consumed"
      : challenge
        ? challengeStatusMessageKey(challenge.status, false)
        : null;
  const errorMessageKey: RiskMessageKey | null = codeError
    ? "challenge.codeRequired"
    : mutation.error && !statusMessageKey
      ? "challenge.invalidCode"
      : null;

  const expiryTime = challengeExpiryTime(challenge, locale);

  return {
    translate,
    locale,
    challenge,
    isLoading: query.isPending,
    loadFailed: Boolean(query.error),
    retry: () => {
      mutation.reset();
      void query.refetch();
    },
    reset: () => {
      mutation.reset();
      form.reset();
    },
    code,
    setCode: (value: string) => {
      setCodeErrorFor(null);
      form.setFieldValue("code", value.replace(/\D/g, "").slice(0, 6));
    },
    submit: () => {
      void form.handleSubmit();
    },
    pending: mutation.isPending,
    verified,
    canSubmit:
      challenge?.status === "pending" &&
      !currentResult &&
      isSixDigitCode(code) &&
      !mutation.isPending,
    statusMessageKey,
    errorMessageKey,
    amountLabel: challengeAmount(challenge, locale),
    expiryLabel: expiryTime ? translate("challenge.expiresAt", { time: expiryTime }) : null,
  };
}

export type RiskChallengeViewProps = ReturnType<typeof useRiskChallengeScreen>;
