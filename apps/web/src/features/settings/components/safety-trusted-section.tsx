"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SafetySettings } from "../use-safety-settings";

/** Trusted merchants with the revoke action. */
export function SafetyTrustedSection({ state }: { state: SafetySettings }): React.JSX.Element {
  const t = useTranslations("settingsSafety");

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t("trusted.title")}</h3>
      {state.trustedMerchants.items.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("trusted.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {state.trustedMerchants.items.map((merchant) => (
            <li key={merchant.merchantId} className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="secondary">{merchant.businessName}</Badge>
              <span className="text-xs text-muted-foreground">{merchant.slug}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => state.trustedMerchants.remove(merchant.merchantId)}
                disabled={state.trustedMerchants.pendingMerchantId === merchant.merchantId}
              >
                {state.trustedMerchants.pendingMerchantId === merchant.merchantId
                  ? t("trusted.untrusting")
                  : t("trusted.untrust")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
