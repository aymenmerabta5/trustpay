"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SendTransferWorkspace } from "../use-send-transfer";
import { CurrencySelect } from "./currency-select";

export function SendForm({ ws }: { ws: SendTransferWorkspace }): React.JSX.Element {
  const t = useTranslations("transfers");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("send.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        {ws.flow.step === "details" ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              ws.flow.review();
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="send-recipient">{t("send.recipientLabel")}</FieldLabel>
                <Input
                  id="send-recipient"
                  value={ws.form.recipientIdentifier}
                  onChange={(event) => ws.form.setRecipientIdentifier(event.target.value)}
                  placeholder={t("send.recipientPlaceholder")}
                  dir="auto"
                  required
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="send-amount">{t("send.amountLabel")}</FieldLabel>
                  <Input
                    id="send-amount"
                    value={ws.form.amount}
                    onChange={(event) => ws.form.setAmount(event.target.value)}
                    inputMode="decimal"
                    placeholder="50.00"
                    dir="ltr"
                    required
                  />
                </Field>
                <CurrencySelect
                  id="send-currency"
                  label={t("send.currencyLabel")}
                  value={ws.form.currency}
                  onChange={ws.form.setCurrency}
                />
              </div>
              <CurrencySelect
                id="send-recipient-currency"
                label={t("send.recipientCurrencyLabel")}
                value={ws.form.recipientCurrency}
                includeSame
                onChange={ws.form.setRecipientCurrency}
              />
              {ws.form.isCrossCurrency ? (
                <p className="text-sm text-muted-foreground">{t("send.fxFeeNote")}</p>
              ) : null}
              <Field>
                <FieldLabel htmlFor="send-note">{t("send.noteLabel")}</FieldLabel>
                <Textarea
                  id="send-note"
                  value={ws.form.note}
                  onChange={(event) => ws.form.setNote(event.target.value)}
                  maxLength={500}
                  dir="auto"
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={ws.form.escrowHold}
                  onCheckedChange={(checked) => ws.form.setEscrowHold(checked === true)}
                  disabled={ws.form.isCrossCurrency}
                />
                {t("send.escrowLabel")}
              </label>
              <Button type="submit" className="w-fit" disabled={ws.flow.pending}>
                {t("send.continue")}
              </Button>
            </FieldGroup>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">{t("send.recipientLabel")}</dt>
                <dd dir="auto">{ws.form.recipientIdentifier}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("send.amountLabel")}</dt>
                <dd>{ws.form.formattedAmount ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("send.currencyLabel")}</dt>
                <dd>{ws.form.currency}</dd>
              </div>
              {ws.form.isCrossCurrency ? (
                <div>
                  <dt className="text-muted-foreground">{t("send.recipientCurrencyLabel")}</dt>
                  <dd>{ws.form.recipientCurrency}</dd>
                </div>
              ) : null}
            </dl>
            {ws.form.isCrossCurrency ? (
              <p className="text-sm text-muted-foreground">{t("send.fxFeeNote")}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={ws.flow.pending}
                onClick={ws.flow.back}
              >
                {t("send.back")}
              </Button>
              <Button type="button" disabled={ws.flow.pending} onClick={ws.flow.submit}>
                {ws.flow.pending ? t("send.sending") : t("send.confirmSend")}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
