"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppForm } from "@/components/ui/form";
import { canApprove, canRevoke } from "./model";
import {
  useApproveActionMutation,
  useDenyActionMutation,
  useRevokeActionMutation,
} from "./mutations";
import { approvalsQueryOptions, resolveRiskControlError } from "./queries";
import { actionDecisionFormSchema, type ActionDecisionFormValues } from "./schema";
import { useRiskControlTranslations } from "./translations";
import type { RiskActionStatus, RiskApproverRole } from "./types";

export interface UseApprovalsOptions {
  /** Role of the signed-in staff member; never inferred here. */
  role?: RiskApproverRole | null;
  status?: RiskActionStatus;
}

type ApprovalDecision = "approve" | "deny" | "revoke";

/**
 * Approvals workflow: filtered action list, selection, the shared reason form
 * and the approve/deny/revoke submissions. The policy hints are conservative
 * pre-flight checks; the server remains authoritative.
 */
export function useApprovals(options: UseApprovalsOptions = {}) {
  const translate = useRiskControlTranslations();
  const [status, setStatus] = React.useState<RiskActionStatus | "">(options.status ?? "");
  const query = useQuery(approvalsQueryOptions(status === "" ? {} : { status }));
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const approve = useApproveActionMutation();
  const deny = useDenyActionMutation();
  const revoke = useRevokeActionMutation();

  const items = query.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const role = options.role ?? null;

  const decisionRef = React.useRef<ApprovalDecision | null>(null);
  const defaultValues: ActionDecisionFormValues = { reason: "" };
  const form = useAppForm({
    defaultValues,
    validators: { onSubmit: actionDecisionFormSchema(translate) },
    onSubmit: async ({ value }) => {
      if (!selected) return;
      const decision = decisionRef.current;
      decisionRef.current = null;
      if (!decision) return;
      const input = { actionId: selected.id, reason: value.reason };
      const ok =
        decision === "approve"
          ? await approve.run(input)
          : decision === "deny"
            ? await deny.run(input)
            : await revoke.run(input);
      if (ok) form.reset();
    },
  });

  async function decide(decision: ApprovalDecision): Promise<void> {
    decisionRef.current = decision;
    try {
      await form.handleSubmit();
    } finally {
      decisionRef.current = null;
    }
  }

  const pending = approve.pending || deny.pending || revoke.pending;
  const actionErrorText = approve.error
    ? (resolveRiskControlError(approve.error) ?? translate("approvals.approveErrorTitle"))
    : deny.error
      ? (resolveRiskControlError(deny.error) ?? translate("approvals.denyErrorTitle"))
      : revoke.error
        ? (resolveRiskControlError(revoke.error) ?? translate("approvals.revokeErrorTitle"))
        : null;

  return {
    translate,
    items,
    status,
    setStatus: (next: RiskActionStatus | "") => {
      setStatus(next);
      setSelectedId(null);
    },
    selected,
    select: (actionId: string | null) => {
      approve.resetError();
      deny.resetError();
      revoke.resetError();
      setSelectedId(actionId);
    },
    isLoading: query.isPending,
    isEmpty: !query.isPending && items.length === 0,
    loadErrorText: query.error
      ? (resolveRiskControlError(query.error) ?? translate("approvals.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
    form,
    pending,
    actionErrorText,
    canApproveSelected: selected ? canApprove(selected, role, new Date()) : false,
    canRevokeSelected: selected ? canRevoke(selected) : false,
    approve: () => decide("approve"),
    deny: () => decide("deny"),
    revoke: () => decide("revoke"),
  };
}

export type ApprovalsViewProps = ReturnType<typeof useApprovals>;
