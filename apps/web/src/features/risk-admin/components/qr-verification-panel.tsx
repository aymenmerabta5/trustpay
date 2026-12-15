"use client";

import { reasonCodeToSafetyMessage, type SafetyLocale } from "@repo/services/risk-safety";
import { Badge } from "@/components/ui/badge";
import { formatRiskAmount } from "../model";
import type { RiskTranslate } from "../translations";
import type { FraudScorerViewProps } from "../use-fraud-scorer";

export interface QrVerificationPanelProps {
  qr: NonNullable<FraudScorerViewProps["result"]>["qrVerification"];
  translate: RiskTranslate;
  locale: string;
}

/**
 * Warning codes are the validator's short reject names; map the ones the
 * customer also sees to their safety-message reason code so the analyst reads
 * the same explanation as the payer. Unknown codes stay as the raw code.
 */
const WARNING_REASON_CODES: Record<string, string> = {
  gallery_scan: "RC_QR_GALLERY_SCAN",
  new_merchant: "RC_QR_NEW_MERCHANT",
  reported_activity: "RC_QR_REPORTED_ACTIVITY",
  merchant_name_mismatch: "RC_QR_MERCHANT_NAME_MISMATCH",
  static_code: "RC_QR_STATIC_CODE",
};

function warningLabel(code: string, locale: string): string {
  const reason = WARNING_REASON_CODES[code];
  if (!reason) return code;
  return reasonCodeToSafetyMessage(reason, locale as SafetyLocale).title;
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
            <Badge key={`${code}-${index}`} variant="outline" title={code}>
              {warningLabel(code, locale)}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
