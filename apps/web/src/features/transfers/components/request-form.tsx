"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { RequestMoneyWorkspace } from "../use-request-money";
import { CurrencySelect } from "./currency-select";

export function RequestForm({ ws }: { ws: RequestMoneyWorkspace }): React.JSX.Element {
  const t = useTranslations("transfers");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("request.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            ws.actions.create();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="request-payer">{t("request.payerLabel")}</FieldLabel>
              <Input
                id="request-payer"
                value={ws.form.payerIdentifier}
                onChange={(event) => ws.form.setPayerIdentifier(event.target.value)}
                dir="auto"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="request-amount">{t("request.amountLabel")}</FieldLabel>
                <Input
                  id="request-amount"
                  value={ws.form.amount}
                  onChange={(event) => ws.form.setAmount(event.target.value)}
                  inputMode="decimal"
                  placeholder="20.00"
                  dir="ltr"
                  required
                />
              </Field>
              <CurrencySelect
                id="request-currency"
                label={t("request.currencyLabel")}
                value={ws.form.currency}
                onChange={ws.form.setCurrency}
              />
              <Field>
                <FieldLabel htmlFor="request-expiry">{t("request.expiryLabel")}</FieldLabel>
                <Input
                  id="request-expiry"
                  value={ws.form.expiryDays}
                  onChange={(event) => ws.form.setExpiryDays(event.target.value)}
                  inputMode="numeric"
                  dir="ltr"
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="request-note">{t("request.noteLabel")}</FieldLabel>
              <Textarea
                id="request-note"
                value={ws.form.note}
                onChange={(event) => ws.form.setNote(event.target.value)}
                maxLength={500}
                dir="auto"
              />
            </Field>
            <Button
              type="submit"
              className="w-fit"
              disabled={ws.flow.pending}
              aria-busy={ws.flow.pending}
            >
              {ws.flow.pending ? t("request.creating") : t("request.create")}
            </Button>
          </FieldGroup>
        </form>
        {ws.created.shareLink ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">{t("request.linkLabel")}:</span>
            <code dir="ltr" className="break-all text-sm">
              {ws.created.shareLink}
            </code>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
