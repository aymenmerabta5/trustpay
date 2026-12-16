"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { runTierShowcase } from "./mutations";
import {
  labErrorCode,
  useInvalidateLabQueries,
  useLatestTierShowcase,
  useTierShowcaseCacheSync,
} from "./queries";

const ERROR_KEYS: Record<string, string> = {
  LAB_UNAUTHENTICATED: "errors.unauthorized",
  LAB_FORBIDDEN: "errors.forbidden",
  LAB_INVALID_INPUT: "errors.invalid",
  LAB_NOT_LAB_USER: "errors.labUser",
  LAB_WALLET_NOT_FOUND: "errors.notFound",
  LAB_PERSISTENCE_FAILED: "errors.generic",
};

export function useTierShowcase() {
  const t = useTranslations("lab");
  const syncCache = useTierShowcaseCacheSync();
  const invalidateLab = useInvalidateLabQueries();
  const showcaseQuery = useLatestTierShowcase();
  const [error, setError] = React.useState<string | null>(null);

  const mutation = useAuthOwnedMutation(async (_input: null) => await runTierShowcase(), {
    onSuccess: async (showcase, _input, isCurrent) => {
      await syncCache(showcase);
      if (isCurrent()) setError(null);
      await invalidateLab();
    },
    onError: (mutationError) => {
      const key = ERROR_KEYS[labErrorCode(mutationError)];
      setError(key ? t(key as never) : t("errors.generic"));
    },
  });

  function run() {
    setError(null);
    void mutation.run(null);
  }

  function refresh() {
    setError(null);
    void showcaseQuery.refetch();
  }

  function dismissError() {
    setError(null);
  }

  return {
    data: {
      showcase: showcaseQuery.data ?? null,
      loading: showcaseQuery.isPending,
      loadError: Boolean(showcaseQuery.error),
      refreshing: showcaseQuery.isFetching,
    },
    state: { pending: mutation.isPending, error },
    actions: { run, refresh, dismissError },
  };
}

export type TierShowcaseModel = ReturnType<typeof useTierShowcase>;
