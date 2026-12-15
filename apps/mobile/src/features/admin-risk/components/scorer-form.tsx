import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { OptionChips } from "@/features/admin-users/components/option-chips";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { FraudScorerModel } from "../use-fraud-scorer";
import { ScorerInput } from "./scorer-input";

const CHANNELS = ["tpe", "internet", "mobile", "p2p"] as const;
const DEVICE_OS = ["android", "ios", "feature_phone"] as const;
const QR_SOURCES = ["camera", "gallery", "url"] as const;

/** The payment fields the QR detector accepts. */
export function ScorerForm({
  t,
  form,
}: {
  t: AdminNativeTranslate;
  form: FraudScorerModel["form"];
}): React.JSX.Element {
  return (
    <View className="gap-4">
      <form.Field name="channel">
        {(field) => (
          <OptionChips
            label={t("scorer.channel")}
            options={CHANNELS.map((value) => ({
              value,
              label: t(`scorer.channels.${value}`),
            }))}
            value={field.state.value}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <ScorerInput
        form={form}
        name="amountDzd"
        label={t("scorer.amount")}
        keyboardType="decimal-pad"
      />
      <ScorerInput form={form} name="merchantWilaya" label={t("scorer.merchantWilaya")} />
      <ScorerInput form={form} name="payerHomeWilaya" label={t("scorer.payerHomeWilaya")} />
      <ScorerInput form={form} name="ipWilaya" label={t("scorer.ipWilaya")} />
      <form.Field name="deviceOs">
        {(field) => (
          <OptionChips
            label={t("scorer.deviceOs")}
            options={DEVICE_OS.map((value) => ({
              value,
              label: t(`scorer.deviceOsValues.${value}`),
            }))}
            value={field.state.value}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <ScorerInput
        form={form}
        name="deviceAgeDays"
        label={t("scorer.deviceAgeDays")}
        keyboardType="number-pad"
      />
      <ScorerInput
        form={form}
        name="failedPins1h"
        label={t("scorer.failedPins")}
        keyboardType="number-pad"
      />
      <ScorerInput
        form={form}
        name="payerTxnCount1h"
        label={t("scorer.payerTxnCount")}
        keyboardType="number-pad"
      />
      <ScorerInput
        form={form}
        name="deviceTxnCount1h"
        label={t("scorer.deviceTxnCount")}
        keyboardType="number-pad"
      />
      <ScorerInput
        form={form}
        name="merchantTxnCount1h"
        label={t("scorer.merchantTxnCount")}
        keyboardType="number-pad"
      />
      <ScorerInput form={form} name="qrPayload" label={t("scorer.qrPayload")} keyboardType="url" />
      <form.Field name="qrSource">
        {(field) => (
          <OptionChips
            label={t("scorer.qrSource")}
            options={QR_SOURCES.map((value) => ({
              value,
              label: t(`scorer.qrSourceValues.${value}`),
            }))}
            value={field.state.value ?? "camera"}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <Button
        disabled={form.state.isSubmitting}
        isLoading={form.state.isSubmitting}
        onPress={() => void form.handleSubmit()}
      >
        {t("scorer.submit")}
      </Button>
    </View>
  );
}
