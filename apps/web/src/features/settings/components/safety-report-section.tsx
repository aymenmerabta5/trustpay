"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SafetySettings } from "../use-safety-settings";
import { SafetyErrorAlert } from "./safety-error-alert";

/** Fraud report form plus the customer's submitted reports. */
export function SafetyReportSection({ state }: { state: SafetySettings }): React.JSX.Element {
  const t = useTranslations("settingsSafety");

  return (
    <>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{t("report.title")}</h3>
        <p className="text-xs text-muted-foreground">{t("report.description")}</p>
        <Field>
          <FieldLabel htmlFor="report-details">{t("report.detailsLabel")}</FieldLabel>
          <Textarea
            id="report-details"
            rows={3}
            value={state.report.details}
            onChange={(event) => state.report.setDetails(event.target.value)}
            placeholder={t("report.detailsPlaceholder")}
            maxLength={2000}
          />
        </Field>
        <Field className="max-w-[320px]">
          <FieldLabel htmlFor="report-receipt">{t("report.receiptLabel")}</FieldLabel>
          <Input
            id="report-receipt"
            value={state.report.receipt}
            onChange={(event) => state.report.setReceipt(event.target.value)}
            dir="ltr"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={state.report.submit}
            disabled={state.report.pending}
          >
            {state.report.pending ? t("report.sending") : t("report.action")}
          </Button>
          {state.report.reference ? (
            <p className="text-xs text-muted-foreground">
              {t("report.success", { reference: state.report.reference })}
            </p>
          ) : null}
        </div>
        <SafetyErrorAlert title={t("report.error")} error={state.report.error} />
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{t("reports.title")}</h3>
        {state.reports.items.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("reports.empty")}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {state.reports.items.map((report) => (
              <li key={report.reference} className="flex flex-wrap items-center gap-2">
                <span dir="ltr">{t("reports.reference", { reference: report.reference })}</span>
                <Badge variant="outline">{t("reports.status", { status: report.status })}</Badge>
                {report.disposition ? (
                  <Badge variant="secondary">
                    {t("reports.disposition", { disposition: report.disposition })}
                  </Badge>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
