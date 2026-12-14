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
import type { MerchantProductsModel } from "../use-merchant-products";

type ProductEditForm = MerchantProductsModel["productEditForm"];

interface ProductEditDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  form: ProductEditForm;
  pending: boolean;
  error: string | null;
}

export function ProductEditDialog({
  open,
  onOpenChange,
  form,
  pending,
  error,
}: ProductEditDialogProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const statusOptions = [
    { label: t("products.statusActive"), value: "active" },
    { label: t("products.statusInactive"), value: "inactive" },
    { label: t("products.statusArchived"), value: "archived" },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("products.editTitle")}</DialogTitle>
          <DialogDescription>{t("products.editDescription")}</DialogDescription>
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
              <form.AppField name="price">
                {(field) => (
                  <field.TextField
                    label={t("products.priceLabel")}
                    required
                    inputMode="decimal"
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="status">
                {(field) => (
                  <field.SelectField label={t("products.statusLabel")} options={statusOptions} />
                )}
              </form.AppField>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("dialogs.cancel")}
              </Button>
              <form.SubmitButton pendingLabel={t("products.save")} disabled={pending}>
                {t("products.save")}
              </form.SubmitButton>
            </DialogFooter>
          </Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
