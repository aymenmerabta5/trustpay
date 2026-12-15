"use client";

import { useState } from "react";
import { useAppForm, useStore } from "@/components/ui/form";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { escalateDispute, exportDisputeAudit, resolveDispute } from "./mutations";
import {
  DISPUTE_RESOLUTION_CODES,
  isDisputeOpen,
  machineErrorCode,
  parseAmountToMinor,
} from "./models";
import { useDispute, useDisputeEvents, useDisputes, useInvalidateDisputes } from "./queries";

const ERROR_KEYS: Record<string, string> = {
  DISPUTE_FORBIDDEN: "forbidden",
  DISPUTE_INVALID_TRANSITION: "closed",
  DISPUTE_INVALID_AMOUNT: "invalidAmount",
  DISPUTE_RESOLUTION_FAILED: "resolutionFailed",
  DISPUTE_RISK_BLOCKED: "riskBlocked",
  DISPUTE_NOT_FOUND: "notFound",
};

type AdminAction =
  | { kind: "escalate"; disputeId: string }
  | {
      kind: "resolve";
      disputeId: string;
      resolution: "resolved_buyer" | "resolved_seller" | "split";
      resolutionNote?: string;
      amountMinor?: number;
    };

export function useAdminDisputes() {
  const t = useTranslations("disputes");
  const disputes = useDisputes();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [auditExport, setAuditExport] = useState<Record<string, unknown> | null>(null);
  const selected = useDispute(selectedId ?? "");
  const selectedEvents = useDisputeEvents(selectedId ?? "");
  const invalidateDisputes = useInvalidateDisputes(selectedId ?? undefined);

  const form = useAppForm({
    defaultValues: {
      resolution: "resolved_buyer" as string,
      buyerAmount: "",
      resolutionNote: "",
    },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (action: AdminAction) => {
      if (action.kind === "escalate") {
        return await escalateDispute({ disputeId: action.disputeId });
      }
      return await resolveDispute({
        disputeId: action.disputeId,
        resolution: action.resolution,
        ...(action.resolutionNote ? { resolutionNote: action.resolutionNote } : {}),
        ...(action.amountMinor !== undefined ? { amountMinor: action.amountMinor } : {}),
      });
    },
    {
      onSuccess: async (_result, _action, isCurrent) => {
        if (!isCurrent()) return;
        await invalidateDisputes();
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? ERROR_KEYS[errorCode] : undefined;
  const displayedError = errorKey
    ? t(`errors.${errorKey}`)
    : mutation.error
      ? t("errors.generic")
      : null;

  const auditMutation = useAuthOwnedMutation(
    async (disputeId: string) => await exportDisputeAudit(disputeId),
    {
      onSuccess: (data, _disputeId, isCurrent) => {
        if (isCurrent()) setAuditExport(data);
      },
    },
  );

  const resolutionOptions = DISPUTE_RESOLUTION_CODES.map((code) => ({
    value: code,
    label: t(`admin.resolutions.${code}`),
  }));

  const selectedItem = selected.data ?? null;

  return {
    queue: {
      items: disputes.data ?? [],
      loading: disputes.isPending,
      error: disputes.error ? t("admin.unavailable") : null,
      retry: () => {
        void disputes.refetch();
      },
      selectedId,
      select: (disputeId: string) => setSelectedId(disputeId),
    },
    selected: {
      item: selectedItem,
      loading: selectedId !== null && selected.isPending,
      events: selectedEvents.data ?? [],
      canResolve: selectedItem !== null && isDisputeOpen(selectedItem.status),
      canEscalate: selectedItem?.status === "open",
    },
    form: {
      resolution: values.resolution,
      setResolution: (value: string) => form.setFieldValue("resolution", value),
      buyerAmount: values.buyerAmount,
      setBuyerAmount: (value: string) => form.setFieldValue("buyerAmount", value),
      resolutionNote: values.resolutionNote,
      setResolutionNote: (value: string) => form.setFieldValue("resolutionNote", value),
      resolutionOptions,
    },
    audit: {
      data: auditExport,
      pending: auditMutation.isPending,
      error: auditMutation.error ? t("errors.generic") : null,
      load: () => {
        if (selectedId) void auditMutation.run(selectedId);
      },
      clear: () => setAuditExport(null),
    },
    flow: {
      pending: mutation.isPending,
      displayedError,
      escalateSelected: () => {
        if (!selectedId) return;
        void mutation.run({ kind: "escalate", disputeId: selectedId });
      },
      resolveSelected: () => {
        if (!selectedId || !selectedItem) return;
        const resolution = values.resolution as "resolved_buyer" | "resolved_seller" | "split";
        let amountMinor: number | undefined;
        if (resolution === "split") {
          const parsed = parseAmountToMinor(values.buyerAmount, selectedItem.currency);
          if (parsed === null) return;
          amountMinor = parsed;
        }
        void mutation.run({
          kind: "resolve",
          disputeId: selectedId,
          resolution,
          ...(values.resolutionNote.trim() ? { resolutionNote: values.resolutionNote.trim() } : {}),
          ...(amountMinor !== undefined ? { amountMinor } : {}),
        });
      },
    },
  };
}

export type AdminDisputesWorkspace = ReturnType<typeof useAdminDisputes>;
