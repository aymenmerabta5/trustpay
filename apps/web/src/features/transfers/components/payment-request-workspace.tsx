"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { PaymentRequestTokenWorkspace } from "../use-payment-request-token";
import { RiskChallengeModal } from "./risk-challenge-modal";

export function PaymentRequestWorkspace(ws: PaymentRequestTokenWorkspace): React.JSX.Element {
  const t = useTranslations("transfers");
  const request = ws.request;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("requestPay.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("requestPay.description")}
        </p>
      </header>

      {ws.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      {ws.loading && !request ? (
        <Skeleton className="h-40 w-full" />
      ) : ws.loadError && !request ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("requestPay.notFound")}</EmptyTitle>
            <EmptyDescription>{ws.loadError}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : request ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2">{t("requestPay.title")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {request.status === "paid" ? (
              <>
                <Badge variant="secondary" className="w-fit">
                  {t("requestPay.paidTitle")}
                </Badge>
                <p className="text-sm text-muted-foreground">{t("requestPay.paidDescription")}</p>
              </>
            ) : request.status === "expired" ? (
              <>
                <Badge variant="secondary" className="w-fit">
                  {t("requestPay.expiredTitle")}
                </Badge>
                <p className="text-sm text-muted-foreground">
                  {t("requestPay.expiredDescription")}
                </p>
              </>
            ) : request.status !== "pending" ? (
              <>
                <Badge variant="secondary" className="w-fit">
                  {t("requestPay.closedTitle")}
                </Badge>
                <p className="text-sm text-muted-foreground">{t("requestPay.closedDescription")}</p>
              </>
            ) : null}
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">{t("requestPay.requestedBy")}</dt>
                <dd dir="auto">{request.requesterUserId}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("requestPay.amount")}</dt>
                <dd>{formatMinor(request.amountMinor, request.currency)}</dd>
              </div>
              {request.note ? (
                <div>
                  <dt className="text-muted-foreground">{t("requestPay.note")}</dt>
                  <dd dir="auto">{request.note}</dd>
                </div>
              ) : null}
              {request.expiresAt ? (
                <div>
                  <dt className="text-muted-foreground">{t("requestPay.expires")}</dt>
                  <dd>
                    <time dateTime={request.expiresAt}>
                      {new Date(request.expiresAt).toLocaleString()}
                    </time>
                  </dd>
                </div>
              ) : null}
            </dl>
            {request.status === "pending" ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={ws.pending} onClick={ws.pay}>
                  {ws.pending ? t("requestPay.paying") : t("requestPay.pay")}
                </Button>
                <Button type="button" variant="outline" disabled={ws.pending} onClick={ws.decline}>
                  {t("requestPay.decline")}
                </Button>
              </div>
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
