"use client";
import { useTranslations } from "next-intl";
import { profileErrorKey } from "./model";
import { useSecurityCenterQuery } from "./queries";

export function useSecurityCenter() {
  const t = useTranslations("profiles");
  const query = useSecurityCenterQuery();
  const errorKey = profileErrorKey(query.error);
  return {
    loading: query.isPending,
    twoFactorEnabled: query.data?.twoFactorEnabled ?? false,
    sessions: query.data?.sessions ?? [],
    activeCount: query.data?.sessions.length ?? 0,
    error: query.error ? (errorKey ? t(errorKey) : t("genericError")) : null,
    retry() {
      void query.refetch();
    },
  };
}

export type SecurityCenterWorkspace = ReturnType<typeof useSecurityCenter>;
