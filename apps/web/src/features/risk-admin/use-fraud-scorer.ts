"use client";

import { useLocale } from "next-intl";
import { useAppForm } from "@/components/ui/form";
import { useScorePaymentMutation } from "./mutations";
import { resolveRiskError } from "./queries";
import { qrPaymentFormSchema, type QrPaymentFormValues } from "./schema";
import { useRiskTranslations } from "./use-risk-translations";

export type ScorerPreset = "ordinary" | "hardCase" | "simSwap" | "newMerchantBurst";

const PRESETS: Record<ScorerPreset, QrPaymentFormValues> = {
  ordinary: {
    channel: "mobile",
    amountDzd: "2500",
    merchantWilaya: "Alger",
    payerHomeWilaya: "Alger",
    ipWilaya: "Alger",
    deviceOs: "android",
    deviceAgeDays: "400",
    failedPins1h: "0",
    payerTxnCount1h: "1",
    deviceTxnCount1h: "1",
    merchantTxnCount1h: "3",
    qrPayload: "",
    qrSource: "camera",
  },
  hardCase: {
    channel: "mobile",
    amountDzd: "800",
    merchantWilaya: "Alger",
    payerHomeWilaya: "Alger",
    ipWilaya: "Alger",
    deviceOs: "android",
    deviceAgeDays: "0",
    failedPins1h: "0",
    payerTxnCount1h: "8",
    deviceTxnCount1h: "8",
    merchantTxnCount1h: "6",
    qrPayload: "",
    qrSource: "camera",
  },
  simSwap: {
    channel: "mobile",
    amountDzd: "45000",
    merchantWilaya: "Alger",
    payerHomeWilaya: "Alger",
    ipWilaya: "Alger",
    deviceOs: "android",
    deviceAgeDays: "0",
    failedPins1h: "4",
    payerTxnCount1h: "3",
    deviceTxnCount1h: "3",
    merchantTxnCount1h: "2",
    qrPayload: "",
    qrSource: "camera",
  },
  newMerchantBurst: {
    channel: "internet",
    amountDzd: "180000",
    merchantWilaya: "Alger",
    payerHomeWilaya: "Alger",
    ipWilaya: "Oran",
    deviceOs: "ios",
    deviceAgeDays: "2",
    failedPins1h: "0",
    payerTxnCount1h: "2",
    deviceTxnCount1h: "2",
    merchantTxnCount1h: "25",
    qrPayload: "",
    qrSource: "camera",
  },
};

/** QR payment scoring workflow for the admin console. */
export function useFraudScorer() {
  const translate = useRiskTranslations();
  const locale = useLocale();
  const mutation = useScorePaymentMutation();
  const result = mutation.data;

  const form = useAppForm({
    defaultValues: PRESETS.ordinary,
    validators: { onSubmit: qrPaymentFormSchema(translate) },
    onSubmit: async ({ value }) => {
      const qrPayload = value.qrPayload.trim();
      await mutation.run({
        amountDzd: Number(value.amountDzd),
        channel: value.channel,
        merchantWilaya: value.merchantWilaya,
        payerHomeWilaya: value.payerHomeWilaya,
        ipWilaya: value.ipWilaya,
        deviceOs: value.deviceOs,
        deviceAgeDays: Number(value.deviceAgeDays),
        failedPins1h: Number(value.failedPins1h),
        payerTxnCount1h: Number(value.payerTxnCount1h),
        deviceTxnCount1h: Number(value.deviceTxnCount1h),
        merchantTxnCount1h: Number(value.merchantTxnCount1h),
        ...(qrPayload ? { qrPayload, qrSource: value.qrSource } : {}),
      });
    },
  });

  function applyPreset(preset: ScorerPreset): void {
    const values = PRESETS[preset];
    for (const [key, value] of Object.entries(values)) {
      form.setFieldValue(key as keyof QrPaymentFormValues, value);
    }
    mutation.reset();
  }

  return {
    translate,
    locale,
    form,
    result,
    pending: mutation.pending,
    errorText: mutation.error
      ? (resolveRiskError(mutation.error) ?? translate("scorer.errorTitle"))
      : null,
    applyPreset,
    resetResult: () => mutation.reset(),
    submit: () => form.handleSubmit(),
  };
}

export type FraudScorerViewProps = ReturnType<typeof useFraudScorer>;
