"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import type { AgentRunViewProps } from "../use-agent-run";

/** Cancel form inside the drawer; the reason is required by the workflow schema. */
export function RunDetailCancel({ agents }: { agents: AgentRunViewProps }): React.JSX.Element {
  const t = agents.translate;
  const form = agents.cancelForm;
  return (
    <section id="run-cancel" aria-labelledby="run-cancel-title" className="flex flex-col gap-3">
      <h2 id="run-cancel-title" className="text-base font-semibold">
        {t("runs.cancelTitle")}
      </h2>
      <form.AppForm>
        <Form form={form} className="flex flex-col gap-3">
          <FieldGroup>
            <form.AppField name="reason">
              {(field) => (
                <field.TextAreaField
                  label={t("runs.cancelReason")}
                  description={t("runs.cancelReasonHint")}
                  disabled={agents.pending}
                  rows={3}
                />
              )}
            </form.AppField>
          </FieldGroup>
          <Button type="submit" variant="destructive" disabled={agents.pending}>
            {t("runs.cancelSubmit")}
          </Button>
        </Form>
      </form.AppForm>
    </section>
  );
}
