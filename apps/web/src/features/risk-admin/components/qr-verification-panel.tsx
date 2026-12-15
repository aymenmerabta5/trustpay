"use client";

import { Badge } from "@/components/ui/badge";
import { formatRiskAmount } from "../model";
import type { RiskTranslate } from "../translations";
import type { FraudScorerViewProps } from "../use-fraud-scorer";

export interface QrVerificationPanelProps {
  qr: NonNullable<FraudScorerViewProps["result"]>["qrVerification"];
  translate: RiskTranslate;
  locale: string;
}

/** Merchant verification block for a scored QR payload (hidden when none was sent). */
export function QrVerificationPanel({
  qr,
  translate,
  locale,
}: QrVerificationPanelProps): React.JSX.Element | null {
  if (!qr) return null;
  const merchant = qr.merchantName?.trim() || null;
  const dzd = (value: number) =>
    formatRiskAmount({ amountMinor: Math.round(value * 100), currency: "DZD" }, locale);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-2.5">
      <span className="text-xs font-medium text-muted-foreground">
        {translate("scorer.qrTitle")}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">
          {merchant ?? translate("scorer.qrUnverifiedMerchant")}
        </span>
        {qr.merchantTrusted ? (
          <Badge variant="default">{translate("scorer.qrVerifiedMerchant")}</Badge>
        ) : null}
        <Badge variant="secondary">
          {qr.isDynamic ? translate("scorer.qrDynamic") : translate("scorer.qrStatic")}
        </Badge>
        {qr.boundAmountDzd !== null ? (
          <Badge variant="outline" className="tabular-nums">
            {translate("scorer.qrBoundAmount")}: {dzd(qr.boundAmountDzd)}
          </Badge>
        ) : null}
      </div>
      {qr.hardRejects.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{translate("scorer.qrHardRejects")}</span>
          {qr.hardRejects.map((code, index) => (
            <Badge key={`${code}-${index}`} variant="destructive">
              {code}
            </Badge>
          ))}
        </div>
      ) : null}
      {qr.warnings.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{translate("scorer.qrWarnings")}</span>
          {qr.warnings.map((code, index) => (
            <Badge key={`${code}-${index}`} variant="outline">
              {code}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
