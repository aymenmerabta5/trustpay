import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/lib/i18n";
import { FormField } from "@/features/admin-users/components/admin-ui";
import { OptionChips } from "@/features/admin-users/components/option-chips";
import type { useAdminDisputes } from "../use-admin-disputes";

export function AdminResolveCard({
  form,
  flow,
}: {
  form: ReturnType<typeof useAdminDisputes>["form"];
  flow: ReturnType<typeof useAdminDisputes>["flow"];
}): React.JSX.Element {
  const t = useTranslations("disputes");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.resolveTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <OptionChips
          label={t("admin.resolutionLabel")}
          options={form.resolutionOptions}
          value={form.resolution}
          disabled={flow.pending}
          onChange={form.setResolution}
        />
        {form.resolution === "split" ? (
          <FormField label={t("admin.buyerAmountLabel")}>
            <Input
              value={form.buyerAmount}
              onChangeText={form.setBuyerAmount}
              keyboardType="decimal-pad"
              editable={!flow.pending}
            />
          </FormField>
        ) : null}
        <FormField label={t("admin.noteLabel")}>
          <Input
            value={form.note}
            onChangeText={form.setNote}
            multiline
            numberOfLines={3}
            maxLength={4000}
            editable={!flow.pending}
            className="h-24 py-2"
            textAlignVertical="top"
          />
        </FormField>
        <Button
          className="self-start"
          disabled={flow.pending}
          isLoading={flow.pending}
          onPress={flow.resolveSelected}
        >
          {flow.pending ? t("admin.resolving") : t("admin.resolveSubmit")}
        </Button>
      </CardContent>
    </Card>
  );
}
