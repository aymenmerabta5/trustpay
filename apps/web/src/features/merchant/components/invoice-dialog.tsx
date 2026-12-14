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
import type { Product } from "../queries";
import type { MerchantInvoicesModel } from "../use-merchant-invoices";

type InvoiceForm = MerchantInvoicesModel["invoiceForm"];

interface InvoiceDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  form: InvoiceForm;
  products: Product[];
  feePreview: string | null;
  pending: boolean;
  error: string | null;
}

export function InvoiceDialog({
  open,
  onOpenChange,
  form,
  products,
  feePreview,
  pending,
  error,
}: InvoiceDialogProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const currencyOptions = SIMULATED_CURRENCIES.map((currency) => ({
    label: currency,
    value: currency,
  }));
  const productOptions = [
    { label: t("invoices.productNone"), value: "" },
    ...products.map((product) => ({ label: product.name, value: product.id })),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("invoices.createTitle")}</DialogTitle>
          <DialogDescription>{t("invoices.createDescription")}</DialogDescription>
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
              <form.AppField name="payerEmail">
                {(field) => (
                  <field.TextField
                    label={t("invoices.payerEmailLabel")}
                    placeholder={t("invoices.payerEmailPlaceholder")}
                    maxLength={255}
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="payerUserId">
                {(field) => (
                  <field.TextField
                    label={t("invoices.payerUserIdLabel")}
                    placeholder={t("invoices.payerUserIdPlaceholder")}
                    maxLength={128}
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="productId">
                {(field) => (
                  <field.SelectField label={t("invoices.productLabel")} options={productOptions} />
                )}
              </form.AppField>
              <form.AppField name="amount">
                {(field) => (
                  <field.TextField
                    label={t("invoices.amountLabel")}
                    placeholder={t("invoices.amountPlaceholder")}
                    required
                    inputMode="decimal"
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="currency">
                {(field) => (
                  <field.SelectField
                    label={t("invoices.currencyLabel")}
                    options={currencyOptions}
                  />
                )}
              </form.AppField>
            </FieldGroup>
            {feePreview ? <p className="text-sm text-muted-foreground">{feePreview}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("dialogs.cancel")}
              </Button>
              <form.SubmitButton pendingLabel={t("invoices.create")} disabled={pending}>
                {t("invoices.create")}
              </form.SubmitButton>
            </DialogFooter>
          </Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
