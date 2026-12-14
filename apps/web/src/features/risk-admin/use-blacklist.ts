"use client";

import { useAppForm } from "@/components/ui/form";
import { useBlacklistMutations } from "./mutations";
import { resolveRiskError, useBlacklistQuery } from "./queries";
import { blacklistEntrySchema, type BlacklistFormValues } from "./schema";
import { useRiskTranslations } from "./use-risk-translations";
import type { BlacklistEntry } from "./types";

/** Blacklist workflow: list entries, add via form, remove directly. */
export function useBlacklist() {
  const translate = useRiskTranslations();
  const query = useBlacklistQuery();
  const mutations = useBlacklistMutations();

  const defaultValues: BlacklistFormValues = { kind: "user", value: "" };
  const form = useAppForm({
    defaultValues,
    validators: { onSubmit: blacklistEntrySchema(translate) },
    onSubmit: async ({ value }) => {
      const ok = await mutations.addEntry(value);
      if (ok) form.reset();
    },
  });

  return {
    translate,
    items: query.data?.items ?? [],
    isLoading: query.isPending,
    loadErrorText: query.error
      ? (resolveRiskError(query.error) ?? translate("blacklist.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
    form,
    pending: mutations.pending,
    removingKey: mutations.removingKey,
    errorText: mutations.error
      ? (resolveRiskError(mutations.error) ?? translate("blacklist.errorTitle"))
      : null,
    removeEntry: (entry: BlacklistEntry) => {
      void mutations.removeEntry(entry);
    },
  };
}

export type BlacklistViewProps = ReturnType<typeof useBlacklist>;
