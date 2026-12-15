"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { isLinkExpired } from "../models";
import type { PayTokenWorkspace } from "../use-pay-token";
import { CheckoutReceipt } from "./checkout-receipt";
import { PayCheckoutForm } from "./pay-checkout-form";
import { PayLinkDetails } from "./pay-link-details";
import { PayQrVerification } from "./pay-qr-verification";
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
          <PayLinkDetails ws={ws} />
          <CardContent className="flex flex-col gap-4">
            {!closed ? (
              <>
                <PayQrVerification ws={ws} />
                <PayCheckoutForm ws={ws} />
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <RiskChallengeModal
        open={ws.challenge.open}
        pending={ws.pending}
        challengeId={ws.challenge.id}
        otpCode={ws.challenge.code}
        onOtpChange={ws.challenge.setCode}
        devOtpCode={ws.challenge.devCode}
        onSubmit={ws.completeChallenge}
        onCancel={ws.cancelChallenge}
      />
    </main>
  );
}
