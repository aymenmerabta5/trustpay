import { useState } from "react";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { useBlacklistMutations } from "./mutations";
import { riskErrorMessage, useBlacklistQuery } from "./queries";
import type { BlacklistEntry, BlacklistKind } from "./types";

export function useBlacklist() {
  const t = useAdminNativeT();
  const query = useBlacklistQuery();
  const mutations = useBlacklistMutations();
  const [kind, setKind] = useState<BlacklistKind>("user");
  const [value, setValue] = useState("");
  const [valueError, setValueError] = useState<string | null>(null);

  async function add(): Promise<void> {
    const trimmed = value.trim();
    if (!trimmed) {
      setValueError(t("rules.blacklist.valueRequired"));
      return;
    }
    setValueError(null);
    mutations.resetError();
    try {
      await mutations.add.mutateAsync({ kind, value: trimmed });
      setValue("");
    } catch {
      /* The mutation error is rendered by the blacklist panel. */
    }
  }

  function remove(entry: BlacklistEntry): void {
    mutations.resetError();
    mutations.remove.mutate(entry);
  }

  return {
    t,
    items: query.data?.items ?? [],
    isLoading: query.isPending,
    loadErrorText: riskErrorMessage(query.error, t("rules.blacklist.errorTitle")),
    retry: () => {
      void query.refetch();
    },
    kind,
    setKind,
    value,
    setValue: (next: string) => {
      setValue(next);
      if (valueError) setValueError(null);
    },
    valueError,
    add,
    remove,
    pending: mutations.pending,
    removingKey: mutations.removingKey,
    errorText: riskErrorMessage(mutations.error, t("rules.blacklist.errorTitle")),
  };
}

export type BlacklistModel = ReturnType<typeof useBlacklist>;
