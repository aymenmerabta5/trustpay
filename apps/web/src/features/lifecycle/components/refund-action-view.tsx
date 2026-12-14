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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { RefundRequestModel } from "../use-refund";

/** Pure view for the refund-request dialog; workflow lives in use-refund.ts. */
export function RefundActionView({
  model,
  label,
}: {
  model: RefundRequestModel;
  label?: string;
}): React.JSX.Element {
  const t = useTranslations("lifecycle");
  return (
    <Dialog open={model.open} onOpenChange={(next) => model.setOpen(next)}>
      <DialogTrigger>
        <Button type="button" variant="outline" size="sm">
          {label ?? t("refunds.requestAction")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("refunds.dialogTitle")}</DialogTitle>
          <DialogDescription>{t("refunds.dialogDescription")}</DialogDescription>
        </DialogHeader>
        {model.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{model.displayedError}</AlertDescription>
          </Alert>
        ) : null}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            model.submit();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="refund-amount">{t("refunds.amountLabel")}</FieldLabel>
              <Input
                id="refund-amount"
                value={model.amount}
                onChange={(event) => model.setAmount(event.target.value)}
                inputMode="decimal"
                placeholder="10.00"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="refund-reason">{t("refunds.reasonLabel")}</FieldLabel>
              <Textarea
                id="refund-reason"
                value={model.reason}
                onChange={(event) => model.setReason(event.target.value)}
                maxLength={500}
              />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              disabled={model.pending}
              onClick={() => model.setOpen(false)}
            >
              {t("refunds.cancel")}
            </Button>
            <Button type="submit" disabled={model.pending}>
              {model.pending ? t("refunds.submitting") : t("refunds.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
