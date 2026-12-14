"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor, isLinkExpired } from "../models";
import type { PayTokenWorkspace } from "../use-pay-token";
import { CheckoutReceipt } from "./checkout-receipt";
import { RiskChallengeModal } from "./risk-challenge-modal";

export function PayWorkspace(ws: PayTokenWorkspace): React.JSX.Element {
  const t = useTranslations("checkout");
  const link = ws.link;
  const expired = link ? isLinkExpired(link) : false;
  const closed = !link || link.status !== "active" || expired;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("pay.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("pay.description")}
        </p>
      </header>

      {ws.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      {ws.result ? (
        <CheckoutReceipt session={ws.result} />
      ) : ws.loading && !link ? (
        <Skeleton className="h-40 w-full" />
      ) : ws.loadError && !link ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("pay.notFound")}</EmptyTitle>
            <EmptyDescription>{ws.loadError}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : link ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2" dir="auto">
              {link.title}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {closed ? (
              <Badge variant="secondary" className="w-fit">
                {expired ? t("pay.expiredTitle") : t("pay.closedTitle")}
              </Badge>
            ) : null}
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              {link.merchantSlug ? (
                <div>
                  <dt className="text-muted-foreground">{t("pay.merchant")}</dt>
                  <dd dir="auto">{link.merchantSlug}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-muted-foreground">{t("pay.amount")}</dt>
                <dd>
                  {link.amountMinor !== null
                    ? formatMinor(link.amountMinor, link.currency)
                    : ws.amountMinor !== null
                      ? formatMinor(ws.amountMinor, link.currency)
                      : "—"}
                </dd>
              </div>
              {link.description ? (
                <div>
                  <dt className="text-muted-foreground">{t("pay.note")}</dt>
                  <dd dir="auto">{link.description}</dd>
                </div>
              ) : null}
              {link.expiresAt ? (
                <div>
                  <dt className="text-muted-foreground">{t("pay.expires")}</dt>
                  <dd>
                    <time dateTime={link.expiresAt}>
                      {new Date(link.expiresAt).toLocaleString()}
                    </time>
                  </dd>
                </div>
              ) : null}
            </dl>
            {!closed ? (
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
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <RiskChallengeModal
        open={ws.challengeOpen}
        pending={ws.pending}
        onRequestStepUp={ws.completeChallenge}
        onCancel={ws.cancelChallenge}
      />
    </main>
  );
}
