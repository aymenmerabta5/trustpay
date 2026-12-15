"use client";
import * as React from "react";
import { useForm } from "@tanstack/react-form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { requestPayout } from "./mutations";
import { merchantErrorKey, newIdempotencyKey, parseMerchantAmountMinor } from "./model";
import { merchantErrorCode, useInvalidateMerchantQueries } from "./queries";
import { useMerchantT } from "./use-merchant-translations";

type PayoutValues = { amount: string; currency: string };

/** Payout-now workflow (threshold and balance enforced server-side). */
export function useMerchantPayouts() {
  const t = useMerchantT();
  const invalidate = useInvalidateMerchantQueries();
  const [payoutOpen, setPayoutOpen] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const payoutKeyRef = React.useRef(newIdempotencyKey());

  const payoutForm = useForm({
    defaultValues: { amount: "", currency: "DZD" } satisfies PayoutValues,
    onSubmit: async ({ value }) => {
      setFormError(null);
      void mutation.run({ values: value });
    },
  });

  const mutation = useAuthOwnedMutation(
    async (action: { values: PayoutValues }) => {
      const amountMinor = parseMerchantAmountMinor(action.values.amount, action.values.currency);
      if (amountMinor === null) throw new Error("invalid-amount");
      return await requestPayout({
        amountMinor,
        currency: action.values.currency,
        idempotencyKey: payoutKeyRef.current,
      });
    },
    {
      onSuccess: async (_result, _action, isCurrent) => {
        await invalidate();
        if (!isCurrent()) return;
        setFormError(null);
        payoutKeyRef.current = newIdempotencyKey();
        payoutForm.reset();
        setPayoutOpen(false);
      },
      onError: (error) => {
        if (error.message === "invalid-amount") {
          setFormError(t("errors.invalidAmount"));
          return;
        }
        const key = merchantErrorKey(merchantErrorCode(error));
        setFormError(key ? t(key) : t("errors.generic"));
      },
    },
  );

  return {
    payoutForm,
    payoutOpen,
    setPayoutOpen,
    openPayout: () => {
      setFormError(null);
      setPayoutOpen(true);
    },
    formError,
    pending: mutation.isPending,
  };
}

export type MerchantPayoutsModel = ReturnType<typeof useMerchantPayouts>;
