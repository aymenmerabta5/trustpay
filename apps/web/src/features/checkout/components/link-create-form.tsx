"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { CheckoutLinksWorkspace } from "../use-checkout-links";
import { CurrencySelect } from "./currency-select";

export function LinkCreateForm({ ws }: { ws: CheckoutLinksWorkspace }): React.JSX.Element {
  const t = useTranslations("checkout");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("links.createTitle")}</CardTitle>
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
              <FieldLabel htmlFor="link-title">{t("links.titleLabel")}</FieldLabel>
              <Input
                id="link-title"
                value={ws.form.title}
                onChange={(event) => ws.form.setTitle(event.target.value)}
                dir="auto"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="link-description">{t("links.descriptionLabel")}</FieldLabel>
              <Textarea
                id="link-description"
                value={ws.form.description}
                onChange={(event) => ws.form.setDescription(event.target.value)}
                maxLength={1000}
                dir="auto"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={ws.form.fixedAmount}
                    onCheckedChange={(checked) => ws.form.setFixedAmount(checked === true)}
                  />
                  {t("links.fixedAmountLabel")}
                </label>
              </Field>
              <CurrencySelect
                id="link-currency"
                label={t("links.currencyLabel")}
                value={ws.form.currency}
                onChange={ws.form.setCurrency}
              />
            </div>
            {ws.form.fixedAmount ? (
              <Field>
                <FieldLabel htmlFor="link-amount">{t("links.amountLabel")}</FieldLabel>
                <Input
                  id="link-amount"
                  value={ws.form.amount}
                  onChange={(event) => ws.form.setAmount(event.target.value)}
                  inputMode="decimal"
                  placeholder="50.00"
                  dir="ltr"
                  required
                />
              </Field>
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={ws.form.oneTime}
                onCheckedChange={(checked) => ws.form.setOneTime(checked === true)}
              />
              {t("links.oneTimeLabel")}
            </label>
            <Button type="submit" className="w-fit" disabled={ws.flow.pending}>
              {ws.flow.pending ? t("links.creating") : t("links.create")}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
