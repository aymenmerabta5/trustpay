"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { dispositionLabelKey, type CaseCapabilities } from "../model";
import { ANALYST_DISPOSITIONS } from "../schema";
import type { RiskControlTranslate } from "../translations";
import type { AnalystQueueItem } from "../types";
import type { CaseCommandsViewProps } from "../use-cases";

/**
 * Disposition form for the selected case: outcome, optional reason codes and
 * a note. The admin override reuses the same fields against an existing
 * disposition.
 */
export function CaseDispositionForm({
  selected,
  commands,
  capabilities,
  translate,
}: {
  selected: AnalystQueueItem;
  commands: CaseCommandsViewProps;
  capabilities: CaseCapabilities;
  translate: RiskControlTranslate;
}): React.JSX.Element {
  const t = translate;
  const { form, pending } = commands;
  const canSubmit = capabilities.canDecide && selected.status === "in_review";
  return (
    <form.AppForm>
      <Form form={form} className="flex flex-col gap-4">
        <FieldGroup>
          <form.AppField name="disposition">
            {(field) => (
              <field.SelectField
                label={t("cases.dispositionLabel")}
                options={ANALYST_DISPOSITIONS.map((value) => ({
                  value,
                  label: t(dispositionLabelKey(value) ?? "cases.dispositionLabel"),
                }))}
                disabled={pending}
              />
            )}
          </form.AppField>
          <form.AppField name="reasonCodes">
            {(field) => (
              <field.TextField
                label={t("cases.reasonCodesLabel")}
                description={t("cases.reasonCodesHint")}
                placeholder="structuring, velocity"
                dir="ltr"
                disabled={pending}
              />
            )}
          </form.AppField>
          <form.AppField name="notes">
            {(field) => (
              <field.TextAreaField label={t("cases.notesLabel")} rows={3} disabled={pending} />
            )}
          </form.AppField>
        </FieldGroup>
        {!capabilities.canDecide ? (
          <p className="text-sm text-muted-foreground">{t("cases.noRoleHint")}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || !canSubmit}>
            {t("cases.submitDisposition")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending || !capabilities.canOverride || selected.disposition === null}
            onClick={() => void commands.override()}
          >
            {t("cases.override")}
          </Button>
        </div>
        {capabilities.canOverride ? (
          <p className="text-sm text-muted-foreground">{t("cases.overrideHint")}</p>
        ) : null}
      </Form>
    </form.AppForm>
  );
}
