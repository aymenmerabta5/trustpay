"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { RecurringWorkspaceModel } from "../use-recurring";
import { SUPPORTED_CURRENCIES } from "../models";

export function RecurringForm({ ws }: { ws: RecurringWorkspaceModel }): React.JSX.Element {
  const t = useTranslations("lifecycle");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("recurring.createTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            ws.flow.create();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="recurring-merchant">{t("recurring.merchantLabel")}</FieldLabel>
              <Input
                id="recurring-merchant"
                value={ws.form.merchantId}
                onChange={(event) => ws.form.setMerchantId(event.target.value)}
                placeholder={t("recurring.merchantPlaceholder")}
                dir="ltr"
                required
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="recurring-amount">{t("recurring.amountLabel")}</FieldLabel>
                <Input
                  id="recurring-amount"
                  value={ws.form.amount}
                  onChange={(event) => ws.form.setAmount(event.target.value)}
                  inputMode="decimal"
                  placeholder="12.00"
                  dir="ltr"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="recurring-currency">{t("recurring.currencyLabel")}</FieldLabel>
                <select
                  id="recurring-currency"
                  value={ws.form.currency}
                  onChange={(event) => ws.form.setCurrency(event.target.value)}
                  className="flex h-10 w-full items-center rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {SUPPORTED_CURRENCIES.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="recurring-interval">{t("recurring.intervalLabel")}</FieldLabel>
                <select
                  id="recurring-interval"
                  value={ws.form.interval}
                  onChange={(event) => ws.form.setInterval(event.target.value as never)}
                  className="flex h-10 w-full items-center rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {ws.form.intervals.map((interval) => (
                    <option key={interval} value={interval}>
                      {t(`recurring.intervals.${interval}`)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Button type="submit" className="w-fit" disabled={ws.flow.pending}>
              {ws.flow.pending ? t("recurring.creating") : t("recurring.create")}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
