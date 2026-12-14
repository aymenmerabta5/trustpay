"use client";

import { useRef, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { cancelRecurring, createRecurring, pauseRecurring, resumeRecurring } from "./mutations";
import { useLifecycleT } from "./use-lifecycle-translations";
import {
  machineErrorCode,
  newIdempotencyKey,
  parseAmountToMinor,
  RECURRING_INTERVALS,
  SUPPORTED_CURRENCIES,
  type RecurringIntervalValue,
} from "./models";
import { useInvalidateLifecycle, useMyRecurring } from "./queries";

const ERROR_KEYS: Record<string, string> = {
  RECURRING_MERCHANT_NOT_FOUND: "merchantNotFound",
  LIFECYCLE_FORBIDDEN: "forbidden",
  LIFECYCLE_INVALID_STATE: "invalidState",
  LIFECYCLE_INVALID_CURRENCY: "invalidAmount",
};

type RecurringAction =
  | { kind: "create" }
  | { kind: "pause"; recurringId: string }
  | { kind: "resume"; recurringId: string }
  | { kind: "cancel"; recurringId: string };

function cycle<T extends readonly string[]>(options: T, current: string): T[number] {
  const index = options.indexOf(current);
  return (options[(index + 1) % options.length] ?? options[0]) as T[number];
}

export function useRecurring() {
  const t = useLifecycleT();
  const invalidate = useInvalidateLifecycle();
  const list = useMyRecurring();
  const [amountInvalid, setAmountInvalid] = useState(false);
  const idempotencyKeyRef = useRef(newIdempotencyKey("mobile-recurring"));

  const form = useForm({
    defaultValues: {
      merchantId: "",
      amount: "",
      currency: "USD",
      interval: "month" as RecurringIntervalValue,
    },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (action: RecurringAction) => {
      if (action.kind === "create") {
        const amountMinor = parseAmountToMinor(values.amount, values.currency);
        if (amountMinor === null || !values.merchantId.trim()) {
          return { kind: "invalid" as const };
        }
        await createRecurring({
          merchantId: values.merchantId.trim(),
          amountMinor,
          currency: values.currency,
          interval: values.interval,
          idempotencyKey: idempotencyKeyRef.current,
        });
        return { kind: "done" as const };
      }
      if (action.kind === "pause") await pauseRecurring(action.recurringId);
      else if (action.kind === "resume") await resumeRecurring(action.recurringId);
      else await cancelRecurring(action.recurringId);
      return { kind: "done" as const };
    },
    {
      onSuccess: async (outcome, _action, isCurrent) => {
        if (!isCurrent()) return;
        if (outcome.kind === "invalid") {
          setAmountInvalid(true);
          return;
        }
        setAmountInvalid(false);
        await invalidate();
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? ERROR_KEYS[errorCode] : undefined;
  const displayedError = amountInvalid
    ? t("errors.invalidAmount")
    : errorKey
      ? t(`errors.${errorKey}`)
      : mutation.error
        ? t("errors.generic")
        : null;

  return {
    form: {
      merchantId: values.merchantId,
      setMerchantId: (value: string) => form.setFieldValue("merchantId", value),
      amount: values.amount,
      setAmount: (value: string) => {
        setAmountInvalid(false);
        form.setFieldValue("amount", value);
      },
      currency: values.currency,
      setCurrency: (value: string) =>
        form.setFieldValue("currency", cycle(SUPPORTED_CURRENCIES, value)),
      interval: values.interval,
      cycleInterval: () =>
        form.setFieldValue("interval", cycle(RECURRING_INTERVALS, values.interval)),
      intervals: RECURRING_INTERVALS,
    },
    flow: {
      pending: mutation.isPending,
      displayedError,
      create: () => {
        idempotencyKeyRef.current = newIdempotencyKey("mobile-recurring");
        void mutation.run({ kind: "create" });
      },
    },
    list: {
      items: list.data ?? [],
      loading: list.isPending,
      error: list.error ? t("recurring.unavailable") : null,
      pause: (recurringId: string) => void mutation.run({ kind: "pause", recurringId }),
      resume: (recurringId: string) => void mutation.run({ kind: "resume", recurringId }),
      cancel: (recurringId: string) => void mutation.run({ kind: "cancel", recurringId }),
    },
  };
}

export type RecurringWorkspaceModel = ReturnType<typeof useRecurring>;
