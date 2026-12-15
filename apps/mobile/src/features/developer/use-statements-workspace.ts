"use client";
import { useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { usePlatformI18n } from "@/lib/i18n";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { shareStatementCsv } from "./export-file";
import { isCurrencyCode, monthStart, statementRange, toDateInput } from "./model";
import { exportStatement } from "./mutations";
import {
  useDeveloperSession,
  useRefreshDeveloperQueries,
  useStatementDetailQuery,
  useStatementsQuery,
  type StatementSummaryItem,
} from "./queries";
import { useDeveloperT } from "./use-developer-translations";

type StatementAction = { kind: "export"; currency: string; from: string; to: string };

export function useStatementsWorkspace() {
  const t = useDeveloperT();
  const session = useDeveloperSession();
  const { locale } = usePlatformI18n();
  const statementsQuery = useStatementsQuery();
  const refresh = useRefreshDeveloperQueries();
  const [selectedStatementId, setSelectedStatementId] = useState<string | null>(null);
  const detailQuery = useStatementDetailQuery(selectedStatementId);
  const [notice, setNotice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const now = new Date();
  const form = useForm({
    defaultValues: {
      currency: "DZD",
      from: toDateInput(monthStart(now)),
      to: toDateInput(now),
    },
    onSubmit: async ({ value }) => {
      setValidationError(null);
      setNotice(null);
      if (!isCurrencyCode(value.currency)) {
        setValidationError(t("statements.invalidRange"));
        return;
      }
      const range = statementRange(value);
      if (!range) {
        setValidationError(t("statements.invalidRange"));
        return;
      }
      await mutation.run({
        kind: "export",
        currency: value.currency.trim().toUpperCase(),
        from: range.from,
        to: range.to,
      });
    },
  });
  const { currency, from, to } = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (action: StatementAction, isCurrent) => {
      const exported = await exportStatement({ ...action, format: "csv" });
      if (!isCurrent()) return null;
      const fileName = `trustpay-statement-${action.currency}.csv`;
      const outcome = await shareStatementCsv(exported.content, fileName, fileName);
      if (!isCurrent()) return null;
      return outcome;
    },
    {
      onSuccess: (outcome) => {
        if (!outcome) return;
        setNotice(
          outcome.kind === "copied"
            ? t("statements.exportCopied")
            : t("statements.exportReady", { file: outcome.fileName }),
        );
      },
    },
  );

  function openStatement(statement: StatementSummaryItem): void {
    setSelectedStatementId((current) => (current === statement.id ? null : statement.id));
  }

  function prepareExport(period: { currency: string; from: string; to: string }): void {
    setValidationError(null);
    setNotice(null);
    form.setFieldValue("currency", period.currency);
    form.setFieldValue("from", toDateInput(new Date(period.from)));
    form.setFieldValue("to", toDateInput(new Date(period.to)));
  }

  return {
    t,
    locale,
    session: { signedIn: Boolean(session.data?.user), pending: session.isPending },
    list: {
      items: statementsQuery.data?.items ?? [],
      loading: statementsQuery.isPending,
      error: statementsQuery.error ? t("genericError") : null,
      retry: () => void statementsQuery.refetch(),
    },
    detail: {
      data: detailQuery.data ?? null,
      loading: detailQuery.isPending,
      error: detailQuery.error ? t("statements.detailError") : null,
      selectedId: selectedStatementId,
      open: openStatement,
      close: () => setSelectedStatementId(null),
      retry: () => void detailQuery.refetch(),
      prepareExport,
    },
    form: {
      currency,
      from,
      to,
      setCurrency: (value: string) => form.setFieldValue("currency", value),
      setFrom: (value: string) => form.setFieldValue("from", value),
      setTo: (value: string) => form.setFieldValue("to", value),
      submit: () => void form.handleSubmit(),
    },
    flow: {
      pending: mutation.isPending,
      error: mutation.error ? t("genericError") : null,
      validationError,
      notice,
    },
    refreshing: refresh.refreshing,
    refresh: refresh.refresh,
  };
}

export type StatementsWorkspaceModel = ReturnType<typeof useStatementsWorkspace>;
