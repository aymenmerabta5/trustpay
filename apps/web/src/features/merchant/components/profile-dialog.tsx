"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import type { MerchantProfileModel } from "../use-merchant-profile";

type ProfileForm = MerchantProfileModel["profileForm"];

interface ProfileDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  form: ProfileForm;
  pending: boolean;
  error: string | null;
}

export function ProfileDialog({
  open,
  onOpenChange,
  form,
  pending,
  error,
}: ProfileDialogProps): React.JSX.Element {
  const t = useTranslations("merchant");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("profile.editTitle")}</DialogTitle>
          <DialogDescription>{t("profile.editDescription")}</DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>{t("dialogs.errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <form.AppForm>
          <Form form={form} className="flex flex-col gap-4">
            <FieldGroup>
              <form.AppField name="businessName">
                {(field) => (
                  <field.TextField
                    label={t("profile.businessNameLabel")}
                    required
                    maxLength={200}
                  />
                )}
              </form.AppField>
              <form.AppField name="email">
                {(field) => (
                  <field.TextField
                    label={t("profile.emailLabel")}
                    required
                    maxLength={255}
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="feeBps">
                {(field) => (
                  <field.TextField
                    label={t("profile.feeBpsLabel")}
                    required
                    inputMode="numeric"
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="feeFixedMinor">
                {(field) => (
                  <field.TextField
                    label={t("profile.feeFixedLabel")}
                    required
                    inputMode="numeric"
                    dir="ltr"
                  />
                )}
              </form.AppField>
            </FieldGroup>
            <p className="text-sm text-muted-foreground">{t("profile.feeHint")}</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("dialogs.cancel")}
              </Button>
              <form.SubmitButton pendingLabel={t("profile.save")} disabled={pending}>
                {t("profile.save")}
              </form.SubmitButton>
            </DialogFooter>
          </Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
