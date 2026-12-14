"use client";
import { usePlatformI18n } from "@/lib/i18n";
import { createProfilesTranslate, profileErrorKey } from "./model";
import { useSecurityCenterQuery } from "./queries";

export function useSecurityCenter() {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const query = useSecurityCenterQuery();
  const errorKey = profileErrorKey(query.error);
  return {
    loading: query.isPending,
    twoFactorEnabled: query.data?.twoFactorEnabled ?? false,
    sessions: query.data?.sessions ?? [],
    activeCount: query.data?.sessions.length ?? 0,
    error: query.error ? (errorKey ? t(errorKey) : t("genericError")) : null,
    retry: () => {
      void query.refetch();
    },
  };
}

export type SecurityCenterWorkspace = ReturnType<typeof useSecurityCenter>;
