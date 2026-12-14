import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { MerchantProductsModel } from "../use-merchant-products";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantField } from "./merchant-field";
import { MerchantOptionPicker } from "./merchant-option-picker";
import { MerchantSheet } from "./merchant-sheet";

interface MerchantProductEditSheetProps {
  model: MerchantProductsModel;
  t: MerchantTranslator;
}

export function MerchantProductEditSheet({
  model,
  t,
}: MerchantProductEditSheetProps): React.JSX.Element {
  const form = model.productEditForm;
  const statusOptions = [
    { label: t("products.statusActive"), value: "active" },
    { label: t("products.statusInactive"), value: "inactive" },
    { label: t("products.statusArchived"), value: "archived" },
  ];
  return (
    <MerchantSheet
      t={t}
      open={model.editingProduct !== null}
      onOpenChange={(open) => {
        if (!open) model.setEditingProduct(null);
      }}
      title={t("products.editTitle")}
      description={t("products.editDescription")}
      error={model.editingProduct ? model.formError : null}
      footer={
        <>
          <Button variant="outline" onPress={() => model.setEditingProduct(null)}>
            <Text>{t("dialogs.cancel")}</Text>
          </Button>
          <Button
            disabled={model.pending}
            isLoading={model.pending}
            onPress={() => void form.handleSubmit()}
          >
            <Text>{t("products.save")}</Text>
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
      <form.Field name="price">
        {(field) => (
          <MerchantField
            label={t("products.priceLabel")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            keyboardType="decimal-pad"
            textAlign="left"
          />
        )}
      </form.Field>
      <form.Field name="status">
        {(field) => (
          <MerchantOptionPicker
            label={t("products.statusLabel")}
            options={statusOptions}
            value={field.state.value}
            onChange={field.handleChange}
            disabled={model.pending}
          />
        )}
      </form.Field>
    </MerchantSheet>
  );
}
