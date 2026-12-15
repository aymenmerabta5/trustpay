"use client";
import type * as React from "react";
import { KeyboardAvoidingView, Platform } from "react-native";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSurfaceTranslations } from "@/lib/translations";
import { SettingsField, SettingsFeedback } from "@/features/settings/components/settings-field";

import type { AccountDeletion } from "../use-account-deletion";
export function DangerZoneView({ model }: { model: AccountDeletion }): React.JSX.Element {
  const t = useSurfaceTranslations("settings");
  const { form } = model;
  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle>{t("danger.title")}</CardTitle>
        <CardDescription>{t("danger.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="destructive" onPress={() => model.onOpenChange(true)}>
          <Text>{t("danger.delete")}</Text>
        </Button>
      </CardContent>
      <Dialog open={model.open} onOpenChange={model.onOpenChange}>
        <DialogContent accessibilityLabel={t("danger.dialogTitle")}>
          <KeyboardAvoidingView
            className="gap-4"
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <DialogHeader>
              <DialogTitle>{t("danger.dialogTitle")}</DialogTitle>
              <DialogDescription>{t("danger.dialogDescription")}</DialogDescription>
            </DialogHeader>
            <SettingsFeedback error={model.error} errorTitle={t("danger.errorTitle")} />
            <form.Field name="password">
              {(field) => (
                <SettingsField
                  field={field}
                  label={t("danger.passwordLabel")}
                  description={t("danger.passwordDescription")}
                  placeholder={t("danger.passwordPlaceholder")}
                  secureTextEntry
                />
              )}
            </form.Field>
            <DialogFooter>
              <Button variant="outline" disabled={model.pending} onPress={model.cancel}>
                <Text>{t("danger.cancel")}</Text>
              </Button>
              <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting] as const}>
                {([canSubmit, submitting]) => (
                  <Button
                    variant="destructive"
                    isLoading={model.pending}
                    disabled={model.pending || !canSubmit || submitting}
                    onPress={() => void form.handleSubmit()}
                  >
                    <Text>{t(model.pending ? "danger.deleting" : "danger.confirm")}</Text>
                  </Button>
                )}
              </form.Subscribe>
            </DialogFooter>
          </KeyboardAvoidingView>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
