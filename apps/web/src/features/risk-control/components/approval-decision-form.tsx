"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { useQueryAuthSession } from "@/components/query-auth-boundary";
import { approverRoleOf } from "../model";
import type { ApprovalsViewProps } from "../use-approvals";

export type ApprovalDecision = "approve" | "deny" | "revoke";

/** Shared reason form for approve / deny / revoke; the schema requires a reason. */
export function ApprovalDecisionForm({
  approvals,
  canDeny,
  onDecision,
}: {
  approvals: ApprovalsViewProps;
  canDeny: boolean;
  /** Called before submitting so the card can show the outcome receipt. */
  onDecision?: (decision: ApprovalDecision) => void;
}): React.JSX.Element {
  const { translate, form } = approvals;
  // The session role is already resolved by the app boundary; the server
  // remains authoritative, this only avoids offering a button it will reject.
  const role = useQueryAuthSession()?.currentRequest?.user?.role ?? null;
  const canDecide = role === null || approverRoleOf(role) !== null;

  async function decide(decision: ApprovalDecision): Promise<void> {
    onDecision?.(decision);
    await approvals[decision]();
  }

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
        {!canDecide ? (
          <p className="text-sm text-muted-foreground">{translate("approvals.noRoleHint")}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={approvals.pending || !approvals.canApproveSelected}
            onClick={() => void decide("approve")}
          >
            {translate("approvals.approve")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={approvals.pending || !canDeny || !canDecide}
            onClick={() => void decide("deny")}
          >
            {translate("approvals.deny")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={approvals.pending || !approvals.canRevokeSelected || !canDecide}
            onClick={() => void decide("revoke")}
          >
            {translate("approvals.revoke")}
          </Button>
        </div>
      </Form>
    </form.AppForm>
  );
}
