"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { formatMinor } from "../models";
import type { DisputesPageWorkspace } from "../use-disputes";

const SELECT_CLASS =
  "flex h-10 w-full items-center rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function OpenDisputeForm({ ws }: { ws: DisputesPageWorkspace }): React.JSX.Element {
  const t = useTranslations("disputes");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("open.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            ws.flow.submit();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="dispute-payment">{t("open.paymentLabel")}</FieldLabel>
              <select
                id="dispute-payment"
                value={ws.form.transferId}
                onChange={(event) => ws.form.setTransferId(event.target.value)}
                className={SELECT_CLASS}
                required
              >
                <option value="">{t("open.paymentPlaceholder")}</option>
                {ws.payments.items.map((payment) => (
                  <option key={payment.id} value={payment.id}>
                    {formatMinor(payment.amountMinor, payment.currency)}
                    {payment.note ? ` · ${payment.note}` : ""}
                  </option>
                ))}
              </select>
              {ws.payments.error ? (
                <p className="text-sm text-destructive">{ws.payments.error}</p>
              ) : null}
              {ws.form.selectedAmountLabel ? (
                <p className="text-sm text-muted-foreground">
                  {t("open.amountLabel")}: {ws.form.selectedAmountLabel}
                </p>
              ) : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="dispute-reason">{t("open.reasonLabel")}</FieldLabel>
              <select
                id="dispute-reason"
                value={ws.form.reasonCode}
                onChange={(event) => ws.form.setReasonCode(event.target.value)}
                className={SELECT_CLASS}
              >
                {ws.form.reasonOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="dispute-details">{t("open.detailsLabel")}</FieldLabel>
              <Textarea
                id="dispute-details"
                value={ws.form.details}
                onChange={(event) => ws.form.setDetails(event.target.value)}
                maxLength={2000}
                dir="auto"
                placeholder={t("open.detailsPlaceholder")}
              />
            </Field>
            <Button
              type="submit"
              className="w-fit"
              disabled={ws.flow.pending || ws.form.transferId.length === 0}
            >
              {ws.flow.pending ? t("open.submitting") : t("open.submit")}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
