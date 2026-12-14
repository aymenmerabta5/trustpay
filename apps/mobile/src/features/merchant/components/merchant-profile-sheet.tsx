import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { MerchantProfileModel } from "../use-merchant-profile";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantField } from "./merchant-field";
import { MerchantSheet } from "./merchant-sheet";

interface MerchantProfileSheetProps {
  model: MerchantProfileModel;
  t: MerchantTranslator;
}

export function MerchantProfileSheet({ model, t }: MerchantProfileSheetProps): React.JSX.Element {
  const form = model.profileForm;
  return (
    <MerchantSheet
      t={t}
      open={model.profileOpen}
      onOpenChange={model.setProfileOpen}
      title={t("profile.editTitle")}
      description={t("profile.editDescription")}
      error={model.profileOpen ? model.formError : null}
      footer={
        <>
          <Button variant="outline" onPress={() => model.setProfileOpen(false)}>
            <Text>{t("dialogs.cancel")}</Text>
          </Button>
          <Button
            disabled={model.pending}
            isLoading={model.pending}
            onPress={() => void form.handleSubmit()}
          >
            <Text>{t("profile.save")}</Text>
          </Button>
        </>
      }
    >
      <form.Field name="businessName">
        {(field) => (
          <MerchantField
            label={t("profile.businessNameLabel")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            maxLength={200}
          />
        )}
      </form.Field>
      <form.Field name="email">
        {(field) => (
          <MerchantField
            label={t("profile.emailLabel")}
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
      <form.Field name="feeBps">
        {(field) => (
          <MerchantField
            label={t("profile.feeBpsLabel")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            keyboardType="number-pad"
            textAlign="left"
          />
        )}
      </form.Field>
      <form.Field name="feeFixedMinor">
        {(field) => (
          <MerchantField
            label={t("profile.feeFixedLabel")}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            keyboardType="number-pad"
            textAlign="left"
          />
        )}
      </form.Field>
      <Text className="text-sm text-muted-foreground">{t("profile.feeHint")}</Text>
    </MerchantSheet>
  );
}
