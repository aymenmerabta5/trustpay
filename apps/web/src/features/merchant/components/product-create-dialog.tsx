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
import type { MerchantProductsModel } from "../use-merchant-products";

type ProductForm = MerchantProductsModel["productForm"];

interface ProductCreateDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  form: ProductForm;
  pending: boolean;
  error: string | null;
}

export function ProductCreateDialog({
  open,
  onOpenChange,
  form,
  pending,
  error,
}: ProductCreateDialogProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const currencyOptions = SIMULATED_CURRENCIES.map((currency) => ({
    label: currency,
    value: currency,
  }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("products.createTitle")}</DialogTitle>
          <DialogDescription>{t("products.createDescription")}</DialogDescription>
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
              <form.AppField name="name">
                {(field) => (
                  <field.TextField label={t("products.nameLabel")} required maxLength={200} />
                )}
              </form.AppField>
              <form.AppField name="description">
                {(field) => (
                  <field.TextField label={t("products.descriptionLabel")} maxLength={2000} />
                )}
              </form.AppField>
              <form.AppField name="sku">
                {(field) => (
                  <field.TextField
                    label={t("products.skuLabel")}
                    placeholder={t("products.skuPlaceholder")}
                    maxLength={128}
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="currency">
                {(field) => (
                  <field.SelectField
                    label={t("products.currencyLabel")}
                    options={currencyOptions}
                  />
                )}
              </form.AppField>
              <form.AppField name="price">
                {(field) => (
                  <field.TextField
                    label={t("products.priceLabel")}
                    placeholder={t("products.pricePlaceholder")}
                    required
                    inputMode="decimal"
                    dir="ltr"
                  />
                )}
              </form.AppField>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("dialogs.cancel")}
              </Button>
              <form.SubmitButton pendingLabel={t("products.create")} disabled={pending}>
                {t("products.create")}
              </form.SubmitButton>
            </DialogFooter>
          </Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
