"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatMinor, qrRejectErrorKey, qrWarningKey } from "../models";
import type { PayTokenWorkspace } from "../use-pay-token";

/** QR payload entry, verification evidence and customer-safe warnings. */
export function PayQrVerification({ ws }: { ws: PayTokenWorkspace }): React.JSX.Element {
  const t = useTranslations("checkout");
  return (
    <div className="flex flex-col gap-3 rounded-md border p-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{t("qr.title")}</p>
        <p className="text-xs text-muted-foreground">{t("qr.description")}</p>
      </div>
      <Textarea
        value={ws.qr.payload}
        onChange={(event) => ws.qr.setPayload(event.target.value)}
        placeholder={t("qr.placeholder")}
        rows={2}
        dir="ltr"
        aria-label={t("qr.title")}
      />
      <div className="flex flex-wrap items-center gap-2">
        {(["camera", "gallery", "url"] as const).map((source) => (
          <Button
            key={source}
            type="button"
            size="sm"
            variant={ws.qr.source === source ? "secondary" : "outline"}
            onClick={() => ws.qr.setSource(source)}
          >
            {t(`qr.source.${source}`)}
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={ws.qr.verifying || !ws.qr.payload.trim()}
          onClick={ws.qr.verify}
        >
          {ws.qr.verifying ? t("qr.verifying") : t("qr.verify")}
        </Button>
      </div>

      {ws.qr.errorKey ? (
        <Alert variant="destructive">
          <AlertTitle>{t("qr.notVerified")}</AlertTitle>
          <AlertDescription>{t(`errors.${ws.qr.errorKey}`)}</AlertDescription>
        </Alert>
      ) : null}

      {ws.qr.verification ? (
        <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3 text-sm">
          <Badge variant={ws.qr.verification.ok ? "secondary" : "destructive"} className="w-fit">
            {ws.qr.verification.ok ? t("qr.verified") : t("qr.notVerified")}
          </Badge>
          <p dir="auto">
            {t("qr.merchantLine", {
              merchant: ws.qr.verification.merchantName ?? t("qr.unknownMerchant"),
            })}
          </p>
          <p dir="ltr">
            {t("qr.amountLine", {
              amount: formatMinor(ws.qr.verification.amountMinor, ws.qr.verification.currency),
            })}
          </p>
          {ws.qr.verification.hardRejects.map((code) => (
            <p key={code} className="text-xs text-destructive">
              {t(`errors.${qrRejectErrorKey(code)}`)}
            </p>
          ))}
          {ws.qr.verification.warnings.map((code) => (
            <p key={code} className="text-xs text-muted-foreground">
              {t(`qr.warnings.${qrWarningKey(code)}`)}
            </p>
          ))}
          {ws.qr.safetyWarnings.map((message) => (
            <div key={message.code} className="flex flex-col gap-0.5">
              <p
                className={
                  message.severity === "danger"
                    ? "text-xs font-medium text-destructive"
                    : "text-xs font-medium"
                }
              >
                {message.title}
              </p>
              <p className="text-xs text-muted-foreground">{message.body}</p>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            variant={ws.merchantTrust.trusted ? "secondary" : "outline"}
            className="w-fit"
            onClick={ws.merchantTrust.toggle}
            disabled={ws.merchantTrust.pending}
          >
            {ws.merchantTrust.trusted ? t("qr.trustedMerchant") : t("qr.trustMerchant")}
          </Button>
          {ws.qr.verification.hardRejects.includes("merchant_name_mismatch") &&
          !ws.qr.merchantNameConfirmed ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="w-fit"
              onClick={ws.qr.confirmMerchantName}
            >
              {t("qr.confirmMismatch")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
