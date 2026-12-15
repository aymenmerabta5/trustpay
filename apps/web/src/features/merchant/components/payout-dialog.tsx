"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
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
import { SIMULATED_CURRENCIES, formatMerchantAmount } from "../model";
import type { MerchantPayoutsModel } from "../use-merchant-payouts";

type PayoutForm = MerchantPayoutsModel["payoutForm"];

interface PayoutDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  form: PayoutForm;
  minPayoutMinor: number;
  pending: boolean;
  error: string | null;
}

export function PayoutDialog({
  open,
  onOpenChange,
  form,
  minPayoutMinor,
  pending,
  error,
}: PayoutDialogProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const locale = useLocale();
  const currencyOptions = SIMULATED_CURRENCIES.map((currency) => ({
    label: currency,
    value: currency,
  }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("payouts.dialogTitle")}</DialogTitle>
          <DialogDescription>{t("payouts.dialogDescription")}</DialogDescription>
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
              <form.AppField name="amount">
                {(field) => (
                  <field.TextField
                    label={t("payouts.amountLabel")}
                    placeholder={t("payouts.amountPlaceholder")}
                    required
                    inputMode="decimal"
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="currency">
                {(field) => (
                  <field.SelectField label={t("payouts.currencyLabel")} options={currencyOptions} />
                )}
              </form.AppField>
            </FieldGroup>
            <p className="text-sm text-muted-foreground">
              {t("payouts.minimumHint", {
                minimum: formatMerchantAmount(minPayoutMinor, "DZD", locale),
              })}
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("dialogs.cancel")}
              </Button>
              <form.SubmitButton pendingLabel={t("payouts.payoutNow")} disabled={pending}>
                {t("payouts.payoutNow")}
              </form.SubmitButton>
            </DialogFooter>
          </Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
