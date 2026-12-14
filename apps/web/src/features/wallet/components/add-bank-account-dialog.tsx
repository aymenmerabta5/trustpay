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
import { SIMULATED_CURRENCIES } from "../model";
import type { WalletPageModel } from "../use-wallet-page";

type BankForm = WalletPageModel["forms"]["bankForm"];

interface AddBankAccountDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  form: BankForm;
  error: string | null;
}

export function AddBankAccountDialog({
  open,
  onOpenChange,
  form,
  error,
}: AddBankAccountDialogProps): React.JSX.Element {
  const t = useTranslations("wallet");
  const currencyOptions = SIMULATED_CURRENCIES.map((currency) => ({
    label: currency,
    value: currency,
  }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("bank.addTitle")}</DialogTitle>
          <DialogDescription>{t("bank.addDescription")}</DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>{t("money.errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <form.AppForm>
          <Form form={form} className="flex flex-col gap-4">
            <FieldGroup>
              <form.AppField name="label">
                {(field) => (
                  <field.TextField label={t("bank.labelLabel")} required maxLength={120} />
                )}
              </form.AppField>
              <form.AppField name="accountNumberMasked">
                {(field) => (
                  <field.TextField
                    label={t("bank.accountNumberLabel")}
                    placeholder={t("bank.accountNumberPlaceholder")}
                    required
                    maxLength={64}
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="currency">
                {(field) => (
                  <field.SelectField label={t("money.currencyLabel")} options={currencyOptions} />
                )}
              </form.AppField>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("money.cancel")}
              </Button>
              <form.SubmitButton pendingLabel={t("bank.add")}>{t("bank.add")}</form.SubmitButton>
            </DialogFooter>
          </Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
