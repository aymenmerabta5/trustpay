"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatLimitMinor } from "../model";
import type { SafetySettings } from "../use-safety-settings";
import { SafetyErrorAlert } from "./safety-error-alert";

/** Receipt reference lookup and the verified receipt snapshot. */
export function SafetyReceiptSection({ state }: { state: SafetySettings }): React.JSX.Element {
  const t = useTranslations("settingsSafety");
  const locale = useLocale();
  const amount = (minor: number, currency: string) => formatLimitMinor(minor, currency, locale);

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t("receipt.title")}</h3>
      <p className="text-xs text-muted-foreground">{t("receipt.description")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <Field className="min-w-[220px] flex-1">
          <FieldLabel htmlFor="receipt-reference">{t("receipt.label")}</FieldLabel>
          <Input
            id="receipt-reference"
            value={state.receipt.reference}
            onChange={(event) => state.receipt.setReference(event.target.value)}
            placeholder={t("receipt.placeholder")}
            dir="ltr"
          />
        </Field>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void state.receipt.verify()}
          disabled={state.receipt.pending || state.receipt.reference.trim().length === 0}
        >
          {state.receipt.pending ? t("receipt.verifying") : t("receipt.action")}
        </Button>
      </div>
      {state.receipt.result?.verified ? (
        <div className="rounded-md bg-muted/40 p-3 text-sm">
          <p className="font-medium">{t("receipt.verified")}</p>
          <p>
            {t("receipt.merchant", { merchant: state.receipt.result.merchantName ?? "TrustPay" })}
          </p>
          <p>
            {t("receipt.amount", {
              amount: amount(
                state.receipt.result.amountMinor ?? 0,
                state.receipt.result.currency ?? "DZD",
              ),
            })}
          </p>
          <p>{t("receipt.status", { status: state.receipt.result.status ?? "unknown" })}</p>
        </div>
      ) : state.receipt.result ? (
        <p className="text-xs text-muted-foreground">{t("receipt.notFound")}</p>
      ) : null}
      <SafetyErrorAlert title={t("receipt.error")} error={state.receipt.error} />
    </section>
  );
}
