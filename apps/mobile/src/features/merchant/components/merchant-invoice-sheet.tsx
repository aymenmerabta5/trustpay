import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { SIMULATED_CURRENCY_OPTIONS } from "../model";
import type { Product } from "../queries";
import type { MerchantInvoicesModel } from "../use-merchant-invoices";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantField } from "./merchant-field";
import { MerchantOptionPicker } from "./merchant-option-picker";
import { MerchantSheet } from "./merchant-sheet";

interface MerchantInvoiceSheetProps {
  model: MerchantInvoicesModel;
  products: Product[];
  t: MerchantTranslator;
}

export function MerchantInvoiceSheet({
  model,
  products,
  t,
}: MerchantInvoiceSheetProps): React.JSX.Element {
  const form = model.invoiceForm;
  const productOptions = [
    { label: t("invoices.productNone"), value: "" },
    ...products.map((product) => ({ label: product.name, value: product.id })),
  ];
  return (
    <MerchantSheet
      t={t}
      open={model.invoiceOpen}
      onOpenChange={model.setInvoiceOpen}
      title={t("invoices.createTitle")}
      description={t("invoices.createDescription")}
      error={model.invoiceOpen ? model.formError : null}
      footer={
        <>
          <Button variant="outline" onPress={() => model.setInvoiceOpen(false)}>
            <Text>{t("dialogs.cancel")}</Text>
          </Button>
          <Button
            disabled={model.pending}
            isLoading={model.pending}
            onPress={() => void form.handleSubmit()}
          >
            <Text>{t("invoices.create")}</Text>
          </Button>
        </>
      }
    >
      <form.Field name="payerEmail">
        {(field) => (
          <MerchantField
            label={t("invoices.payerEmailLabel")}
            placeholder={t("invoices.payerEmailPlaceholder")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            keyboardType="email-address"
            autoCapitalize="none"
            textAlign="left"
            maxLength={255}
          />
        )}
      </form.Field>
      <form.Field name="payerUserId">
        {(field) => (
          <MerchantField
            label={t("invoices.payerUserIdLabel")}
            placeholder={t("invoices.payerUserIdPlaceholder")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            autoCapitalize="none"
            textAlign="left"
            maxLength={128}
          />
        )}
      </form.Field>
      <form.Field name="productId">
        {(field) => (
          <MerchantOptionPicker
            label={t("invoices.productLabel")}
            options={productOptions}
            value={field.state.value}
            onChange={field.handleChange}
            disabled={model.pending}
          />
        )}
      </form.Field>
      <form.Field name="amount">
        {(field) => (
          <MerchantField
            label={t("invoices.amountLabel")}
            placeholder={t("invoices.amountPlaceholder")}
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
            label={t("invoices.currencyLabel")}
            options={SIMULATED_CURRENCY_OPTIONS}
            value={field.state.value}
            onChange={field.handleChange}
            disabled={model.pending}
          />
        )}
      </form.Field>
      {model.feePreview ? (
        <Text className="text-sm text-muted-foreground">{model.feePreview}</Text>
      ) : null}
    </MerchantSheet>
  );
}
