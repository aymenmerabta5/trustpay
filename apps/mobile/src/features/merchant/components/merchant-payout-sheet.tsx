import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { MIN_PAYOUT_MINOR, SIMULATED_CURRENCY_OPTIONS, formatMerchantAmount } from "../model";
import type { MerchantPayoutsModel } from "../use-merchant-payouts";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantField } from "./merchant-field";
import { MerchantOptionPicker } from "./merchant-option-picker";
import { MerchantSheet } from "./merchant-sheet";

interface MerchantPayoutSheetProps {
  model: MerchantPayoutsModel;
  t: MerchantTranslator;
  locale: string;
}

export function MerchantPayoutSheet({
  model,
  t,
  locale,
}: MerchantPayoutSheetProps): React.JSX.Element {
  const form = model.payoutForm;
  return (
    <MerchantSheet
      t={t}
      open={model.payoutOpen}
      onOpenChange={model.setPayoutOpen}
      title={t("payouts.dialogTitle")}
      description={t("payouts.dialogDescription")}
      error={model.payoutOpen ? model.formError : null}
      footer={
        <>
          <Button variant="outline" onPress={() => model.setPayoutOpen(false)}>
            <Text>{t("dialogs.cancel")}</Text>
          </Button>
          <Button
            disabled={model.pending}
            isLoading={model.pending}
            onPress={() => void form.handleSubmit()}
          >
            <Text>{t("payouts.payoutNow")}</Text>
          </Button>
        </>
      }
    >
      <form.Field name="amount">
        {(field) => (
          <MerchantField
            label={t("payouts.amountLabel")}
            placeholder={t("payouts.amountPlaceholder")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            keyboardType="decimal-pad"
            textAlign="left"
          />
        )}
      </form.Field>
      <form.Field name="currency">
        {(field) => (
          <MerchantOptionPicker
            label={t("payouts.currencyLabel")}
            options={SIMULATED_CURRENCY_OPTIONS}
            value={field.state.value}
            onChange={field.handleChange}
            disabled={model.pending}
          />
        )}
      </form.Field>
      <Text className="text-sm text-muted-foreground">
        {t("payouts.minimumHint").replace(
          "{minimum}",
          formatMerchantAmount(MIN_PAYOUT_MINOR, "USD", locale),
        )}
      </Text>
    </MerchantSheet>
  );
}
