"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { useQueryAuthSession } from "@/components/query-auth-boundary";
import type { ControlsViewProps } from "../use-controls";

const SWITCHES = [
  "agentsEnabled",
  "tier2Enabled",
  "tier3Enabled",
  "actionsEnabled",
  "autoDispatchEnabled",
] as const;

/** Versioned kill-switch/caps/budget form with the mandatory audit reason. */
export function ControlStateForm({ controls }: { controls: ControlsViewProps }): React.JSX.Element {
  const t = controls.translate;
  const form = controls.form;
  // `updateState` requires control:kill-switch (admin/superAdmin). Read the
  // role the app boundary already resolved instead of offering a save the
  // server will reject; the server stays authoritative.
  const role = useQueryAuthSession()?.currentRequest?.user?.role ?? null;
  const canManage = role === null || role === "admin" || role === "superAdmin";
  return (
    <form.AppForm>
      <Form form={form} className="flex flex-col gap-5">
        <FieldGroup>
          {SWITCHES.map((name) => (
            <form.AppField key={name} name={name}>
              {(field) => (
                <field.CheckboxField label={t(`control.${name}`)} disabled={controls.pending} />
              )}
            </form.AppField>
          ))}
          <div className="grid gap-4 sm:grid-cols-2">
            <form.AppField name="maxConcurrentRuns">
              {(field) => (
                <field.TextField
                  label={t("control.maxConcurrentRuns")}
                  inputMode="numeric"
                  dir="ltr"
                  disabled={controls.pending}
                />
              )}
            </form.AppField>
            <form.AppField name="maxRunsPerHour">
              {(field) => (
                <field.TextField
                  label={t("control.maxRunsPerHour")}
                  inputMode="numeric"
                  dir="ltr"
                  disabled={controls.pending}
                />
              )}
            </form.AppField>
          </div>
          <form.AppField name="dailyBudgetMinor">
            {(field) => (
              <field.TextField
                label={t("control.dailyBudget")}
                description={`${t("control.dailyBudget")} · ${controls.dailyBudgetText ?? "—"}`}
                inputMode="numeric"
                dir="ltr"
                disabled={controls.pending}
              />
            )}
          </form.AppField>
          <form.AppField name="reason">
            {(field) => (
              <field.TextAreaField
                label={t("control.reason")}
                description={t("control.reasonHint")}
                disabled={controls.pending}
                rows={3}
              />
            )}
          </form.AppField>
        </FieldGroup>

        {controls.updateErrorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("control.updateErrorTitle")}</AlertTitle>
            <AlertDescription>{controls.updateErrorText}</AlertDescription>
          </Alert>
        ) : controls.updatedState ? (
          <Alert>
            <AlertTitle>{t("control.updateSuccess")}</AlertTitle>
            <AlertDescription>
              {t("control.version")}: {controls.updatedState.version}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={controls.pending || !canManage}>
            {controls.pending ? t("control.saving") : t("control.save")}
          </Button>
          {controls.updateErrorText ? (
            <Button type="button" variant="outline" onClick={controls.resetUpdateError}>
              {t("common.close")}
            </Button>
          ) : null}
        </div>
        {!canManage ? (
          <p className="text-sm text-muted-foreground">{t("approvals.noRoleHint")}</p>
        ) : null}
      </Form>
    </form.AppForm>
  );
}
