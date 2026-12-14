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
import type { BankAccount } from "../queries";
import type { WalletPageModel } from "../use-wallet-page";

type MoneyForm = WalletPageModel["forms"]["topupForm"];

interface WalletMoneyDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description: string;
  submitLabel: string;
  form: MoneyForm;
  bankOptions: BankAccount[];
  pending: boolean;
  error: string | null;
}

export function WalletMoneyDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  form,
  bankOptions,
  pending,
  error,
}: WalletMoneyDialogProps): React.JSX.Element {
  const t = useTranslations("wallet");
  const currencyOptions = SIMULATED_CURRENCIES.map((currency) => ({
    label: currency,
    value: currency,
  }));
  const bankFieldOptions = [
    { label: t("money.defaultBank"), value: "" },
    ...bankOptions.map((account) => ({
      label: `${account.label} (${account.accountNumberMasked})`,
      value: account.id,
    })),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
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
              <form.AppField name="amount">
                {(field) => (
                  <field.TextField
                    label={t("money.amountLabel")}
                    placeholder={t("money.amountPlaceholder")}
                    inputMode="decimal"
                    required
                  />
                )}
              </form.AppField>
              <form.AppField name="currency">
                {(field) => (
                  <field.SelectField label={t("money.currencyLabel")} options={currencyOptions} />
                )}
              </form.AppField>
              <form.AppField name="bankAccountId">
                {(field) => (
                  <field.SelectField
                    label={t("money.bankAccountLabel")}
                    options={bankFieldOptions}
                  />
                )}
              </form.AppField>
            </FieldGroup>
            {bankOptions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("money.noBankAccount")}</p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("money.cancel")}
              </Button>
              <form.SubmitButton pendingLabel={submitLabel}>{submitLabel}</form.SubmitButton>
            </DialogFooter>
          </Form>
        </form.AppForm>
        {pending ? <span className="sr-only" role="status" /> : null}
      </DialogContent>
    </Dialog>
  );
}
