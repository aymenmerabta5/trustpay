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
    alreadyConsumed: boolean;
    status: string;
  } | null>(null);
  const [codeError, setCodeError] = useState(false);

  const form = useForm({
    defaultValues: { code: "" },
    onSubmit: async ({ value }): Promise<void> => {
      if (!isSixDigitCode(value.code)) {
        setCodeError(true);
        return;
      }
      setCodeError(false);
      await mutation.run(value.code.trim());
    },
  });
  const { code } = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (verifyCode: string) => verifyRiskChallenge({ challengeId, code: verifyCode }),
    {
      onSuccess: async (verifyResult, _code, isCurrent) => {
        if (!isCurrent()) return;
        setResult({ alreadyConsumed: verifyResult.alreadyConsumed, status: verifyResult.status });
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
  const statusMessageKey: RiskMessageKey | null = result
    ? challengeStatusMessageKey(
        result.status as "pending" | "consumed" | "expired" | "locked",
        result.alreadyConsumed,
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
    code,
    setCode: (value: string) => {
      setCodeError(false);
      form.setFieldValue("code", value.replace(/\D/g, "").slice(0, 6));
    },
    submit: () => {
      void form.handleSubmit();
    },
    pending: mutation.isPending,
    canSubmit:
      challenge?.status === "pending" && !result && isSixDigitCode(code) && !mutation.isPending,
    statusMessageKey,
    errorMessageKey,
    amountLabel: challengeAmount(challenge, locale),
    expiryLabel: expiryTime ? translate("challenge.expiresAt", { time: expiryTime }) : null,
  };
}

export type RiskChallengeViewProps = ReturnType<typeof useRiskChallengeScreen>;
