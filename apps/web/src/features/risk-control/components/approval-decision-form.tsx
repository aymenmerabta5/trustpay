"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import type { ApprovalsViewProps } from "../use-approvals";

/** Shared reason form for approve / deny / revoke; the schema requires a reason. */
export function ApprovalDecisionForm({
  approvals,
  canDeny,
}: {
  approvals: ApprovalsViewProps;
  canDeny: boolean;
}): React.JSX.Element {
  const { translate, form } = approvals;
  return (
    <form.AppForm>
      <Form form={form} className="flex flex-col gap-4">
        <FieldGroup>
          <form.AppField name="reason">
            {(field) => (
              <field.TextAreaField
                label={translate("approvals.reason")}
                description={translate("approvals.reasonHint")}
                disabled={approvals.pending}
                rows={3}
              />
            )}
          </form.AppField>
        </FieldGroup>
        {approvals.actionErrorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("errors.actionTitle")}</AlertTitle>
            <AlertDescription>{approvals.actionErrorText}</AlertDescription>
          </Alert>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={approvals.pending || !approvals.canApproveSelected}
            onClick={() => void approvals.approve()}
          >
            {translate("approvals.approve")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={approvals.pending || !canDeny}
            onClick={() => void approvals.deny()}
          >
            {translate("approvals.deny")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={approvals.pending || !approvals.canRevokeSelected}
            onClick={() => void approvals.revoke()}
          >
            {translate("approvals.revoke")}
          </Button>
        </div>
      </Form>
    </form.AppForm>
  );
}
