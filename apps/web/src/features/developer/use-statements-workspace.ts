"use client";

import { useState } from "react";
import { useAppForm, useStore } from "@/components/ui/form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { exportStatement } from "./mutations";
import { useStatementsQuery } from "./queries";

type StatementAction = { kind: "export"; currency: string; from: string; to: string };

export function useStatementsWorkspace() {
  const statementsQuery = useStatementsQuery();
  const [downloadName, setDownloadName] = useState<string | null>(null);

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const form = useAppForm({
    defaultValues: {
      currency: "USD",
      from: monthStart.toISOString().slice(0, 10),
      to: now.toISOString().slice(0, 10),
    },
    onSubmit: async ({ value }): Promise<void> => {
      await mutation.run({
        kind: "export",
        currency: value.currency.toUpperCase(),
        from: new Date(`${value.from}T00:00:00.000Z`).toISOString(),
        to: new Date(`${value.to}T23:59:59.999Z`).toISOString(),
      });
    },
  });
  const currency = useStore(form.store, (state) => state.values.currency);
  const from = useStore(form.store, (state) => state.values.from);
  const to = useStore(form.store, (state) => state.values.to);

  const mutation = useAuthOwnedMutation(async (action: StatementAction, isCurrent) => {
    const exported = await exportStatement({ ...action, format: "csv" });
    if (isCurrent()) {
      const blob = new Blob([exported.content], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `trustpay-statement-${action.currency}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setDownloadName(anchor.download);
    }
    return { ok: true };
  }, {});

  return {
    statements: statementsQuery.data?.items ?? [],
    currency,
    setCurrency: (value: string) => form.setFieldValue("currency", value),
    from,
    setFrom: (value: string) => form.setFieldValue("from", value),
    to,
    setTo: (value: string) => form.setFieldValue("to", value),
    pending: mutation.isPending,
    error: mutation.error?.message ?? statementsQuery.error?.message ?? null,
    downloadName,
    submitExport: () => {
      void form.handleSubmit();
    },
  };
}
