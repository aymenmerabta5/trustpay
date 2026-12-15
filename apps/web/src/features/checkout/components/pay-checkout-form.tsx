"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { PayTokenWorkspace } from "../use-pay-token";

/** Amount (when open), guest email and the pay submission. */
export function PayCheckoutForm({ ws }: { ws: PayTokenWorkspace }): React.JSX.Element {
  const t = useTranslations("checkout");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        ws.pay();
      }}
    >
      {ws.needsAmount ? (
        <Field>
          <FieldLabel htmlFor="pay-amount">{t("pay.amountLabel")}</FieldLabel>
          <Input
            id="pay-amount"
            value={ws.amount}
            onChange={(event) => ws.setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="50.00"
            dir="ltr"
            required
          />
        </Field>
      ) : null}
      <Field>
        <FieldLabel htmlFor="pay-guest-email">{t("pay.guestEmailLabel")}</FieldLabel>
        <Input
          id="pay-guest-email"
          type="email"
          value={ws.guestEmail}
          onChange={(event) => ws.setGuestEmail(event.target.value)}
          autoComplete="email"
          dir="ltr"
        />
        <p className="text-xs text-muted-foreground">{t("pay.guestEmailHint")}</p>
      </Field>
      <Button type="submit" className="w-fit" disabled={ws.pending}>
        {ws.pending ? t("pay.paying") : t("pay.pay")}
      </Button>
    </form>
  );
}
