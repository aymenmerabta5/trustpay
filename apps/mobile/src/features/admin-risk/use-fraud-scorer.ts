"use client";
import { useForm } from "@tanstack/react-form";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { usePlatformI18n } from "@/lib/i18n";
import { useScorePaymentMutation } from "./mutations";
import { riskErrorMessage } from "./queries";
import { qrPaymentFormSchema, type QrPaymentFormValues } from "./schema";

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
  const t = useAdminNativeT();
  const { locale } = usePlatformI18n();
  const mutation = useScorePaymentMutation();

  const form = useForm({
    defaultValues: PRESETS.ordinary,
    validators: { onSubmit: qrPaymentFormSchema(t) },
    onSubmit: async ({ value }) => {
      const qrPayload = value.qrPayload?.trim() ?? "";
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
        ...(qrPayload ? { qrPayload, qrSource: value.qrSource ?? "camera" } : {}),
      });
    },
  });

  function applyPreset(preset: ScorerPreset): void {
    form.reset(PRESETS[preset]);
    mutation.reset();
  }

  return {
    t,
    locale,
    form,
    result: mutation.data,
    pending: mutation.pending,
    errorText: riskErrorMessage(mutation.error, t("scorer.errorTitle")),
    applyPreset,
    resetResult: () => mutation.reset(),
    submit: () => form.handleSubmit(),
  };
}

export type FraudScorerModel = ReturnType<typeof useFraudScorer>;
