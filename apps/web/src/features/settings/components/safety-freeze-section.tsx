"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { SafetySettings } from "../use-safety-settings";
import { SafetyErrorAlert } from "./safety-error-alert";

/** Freeze confirmation and the frozen-account state. */
export function SafetyFreezeSection({ state }: { state: SafetySettings }): React.JSX.Element {
  const t = useTranslations("settingsSafety");
  const frozen = state.overview.data?.frozen === true || state.freeze.succeeded;

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t("freeze.title")}</h3>
      <p className="text-xs text-muted-foreground">{t("freeze.description")}</p>
      {frozen ? (
        <Alert>
          <AlertTitle>{t("freeze.title")}</AlertTitle>
          <AlertDescription>
            {t("freeze.frozen", {
              reason: state.overview.data?.freezeReason ?? "CUSTOMER_FREEZE",
            })}
          </AlertDescription>
        </Alert>
      ) : state.freeze.confirming ? (
        <div className="flex flex-col gap-3 rounded-md border border-destructive/40 p-3">
          <p className="text-sm font-medium">{t("freeze.confirmTitle")}</p>
          <p className="text-xs text-muted-foreground">{t("freeze.confirmDescription")}</p>
          <Field>
            <FieldLabel htmlFor="freeze-reason">{t("freeze.reasonLabel")}</FieldLabel>
            <Input
              id="freeze-reason"
              value={state.freeze.reason}
              onChange={(event) => state.freeze.setReason(event.target.value)}
              placeholder={t("freeze.reasonPlaceholder")}
              maxLength={200}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={state.freeze.confirm}
              disabled={state.freeze.pending}
            >
              {t("freeze.confirm")}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={state.freeze.cancel}>
              {t("freeze.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="w-fit"
          onClick={state.freeze.start}
        >
          {t("freeze.action")}
        </Button>
      )}
      <SafetyErrorAlert title={t("freeze.error")} error={state.freeze.error} />
    </section>
  );
}
