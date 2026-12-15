"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { SafetySettings } from "../use-safety-settings";
import { SafetyFreezeSection } from "./safety-freeze-section";
import { SafetyLimitSection } from "./safety-limit-section";
import { SafetyReceiptSection } from "./safety-receipt-section";
import { SafetyRefundSection } from "./safety-refund-section";
import { SafetyReportSection } from "./safety-report-section";
import { SafetyTrustedSection } from "./safety-trusted-section";

/** Customer safety card: limit, freeze, trust, receipts, reports, refund path. */
export function SafetyView(state: SafetySettings): React.JSX.Element {
  const t = useTranslations("settingsSafety");

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("title")}</CardTitle>
        <CardDescription className="max-w-[70ch]">{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <SafetyLimitSection state={state} />
        <SafetyFreezeSection state={state} />
        <SafetyTrustedSection state={state} />
        <SafetyReceiptSection state={state} />
        <SafetyReportSection state={state} />
        <SafetyRefundSection />
      </CardContent>
    </Card>
  );
}
