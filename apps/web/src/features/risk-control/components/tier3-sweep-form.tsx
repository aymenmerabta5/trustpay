"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { useQueryAuthSession } from "@/components/query-auth-boundary";
import { RISK_SWEEP_ENTITY_TYPES } from "../schema";
import type { AgentRunViewProps } from "../use-agent-run";

/** Tier 3 sweep: ISO window, optional entity filter and an operator reason. */
export function Tier3SweepForm({ agents }: { agents: AgentRunViewProps }): React.JSX.Element {
  const t = agents.translate;
  const form = agents.sweepForm;
  // `startTier3Sweep` requires agent:control (admin/superAdmin); the server
  // re-checks, this only hides a button it would refuse.
  const role = useQueryAuthSession()?.currentRequest?.user?.role ?? null;
  const canSweep = role === null || role === "admin" || role === "superAdmin";
  const entityTypeItems = [
    { value: "", label: t("runs.entityTypeAny") },
    ...RISK_SWEEP_ENTITY_TYPES.map((entity) => ({
      value: entity,
      label: t(`runs.entityTypeValues.${entity}`),
    })),
  ];
  return (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle as="h2">{t("runs.sweepTitle")}</CardTitle>
        <CardDescription>{t("runs.sweepDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form.AppForm>
          <Form form={form} className="flex flex-col gap-4">
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <form.AppField name="windowStart">
                  {(field) => (
                    <field.TextField
                      label={t("runs.windowStart")}
                      placeholder="2026-12-15T00:00:00Z"
                      dir="ltr"
                      disabled={agents.pending}
                      autoComplete="off"
                    />
                  )}
                </form.AppField>
                <form.AppField name="windowEnd">
                  {(field) => (
                    <field.TextField
                      label={t("runs.windowEnd")}
                      placeholder="2026-12-16T00:00:00Z"
                      dir="ltr"
                      disabled={agents.pending}
                      autoComplete="off"
                    />
                  )}
                </form.AppField>
              </div>
              <form.AppField name="entityType">
                {(field) => (
                  <field.SelectField
                    label={t("runs.entityType")}
                    options={entityTypeItems}
                    disabled={agents.pending}
                  />
                )}
              </form.AppField>
              <form.AppField name="reason">
                {(field) => (
                  <field.TextAreaField
                    label={t("runs.sweepReason")}
                    description={t("control.reasonHint")}
                    disabled={agents.pending}
                    rows={3}
                  />
                )}
              </form.AppField>
            </FieldGroup>
            <Button type="submit" disabled={agents.pending || !canSweep}>
              {t("runs.startSweep")}
            </Button>
            {!canSweep ? (
              <p className="text-sm text-muted-foreground">{t("approvals.noRoleHint")}</p>
            ) : null}
          </Form>
        </form.AppForm>
      </CardContent>
    </Card>
  );
}
