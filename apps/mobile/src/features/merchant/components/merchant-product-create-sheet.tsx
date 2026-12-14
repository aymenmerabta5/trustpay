import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { SIMULATED_CURRENCY_OPTIONS } from "../model";
import type { MerchantProductsModel } from "../use-merchant-products";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantField } from "./merchant-field";
import { MerchantOptionPicker } from "./merchant-option-picker";
import { MerchantSheet } from "./merchant-sheet";

interface MerchantProductCreateSheetProps {
  model: MerchantProductsModel;
  t: MerchantTranslator;
}

export function MerchantProductCreateSheet({
  model,
  t,
}: MerchantProductCreateSheetProps): React.JSX.Element {
  const form = model.productForm;
  return (
    <MerchantSheet
      t={t}
      open={model.productOpen}
      onOpenChange={model.setProductOpen}
      title={t("products.createTitle")}
      description={t("products.createDescription")}
      error={model.productOpen ? model.formError : null}
      footer={
        <>
          <Button variant="outline" onPress={() => model.setProductOpen(false)}>
            <Text>{t("dialogs.cancel")}</Text>
          </Button>
          <Button
            disabled={model.pending}
            isLoading={model.pending}
            onPress={() => void form.handleSubmit()}
          >
            <Text>{t("products.create")}</Text>
          </Button>
        </>
      }
    >
      <form.Field name="name">
        {(field) => (
          <MerchantField
            label={t("products.nameLabel")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            maxLength={200}
          />
        )}
      </form.Field>
      <form.Field name="description">
        {(field) => (
          <MerchantField
            label={t("products.descriptionLabel")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            multiline
            maxLength={2000}
          />
        )}
      </form.Field>
      <form.Field name="sku">
        {(field) => (
          <MerchantField
            label={t("products.skuLabel")}
            placeholder={t("products.skuPlaceholder")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            autoCapitalize="characters"
            textAlign="left"
            maxLength={128}
          />
        )}
      </form.Field>
      <form.Field name="currency">
        {(field) => (
          <MerchantOptionPicker
            label={t("products.currencyLabel")}
            options={SIMULATED_CURRENCY_OPTIONS}
            value={field.state.value}
            onChange={field.handleChange}
            disabled={model.pending}
          />
        )}
      </form.Field>
      <form.Field name="price">
        {(field) => (
          <MerchantField
            label={t("products.priceLabel")}
            placeholder={t("products.pricePlaceholder")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            keyboardType="decimal-pad"
            textAlign="left"
          />
        )}
      </form.Field>
    </MerchantSheet>
  );
}
