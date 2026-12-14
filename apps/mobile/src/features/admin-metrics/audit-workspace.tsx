import type * as React from "react";
import { usePlatformI18n } from "@/lib/i18n";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { useAuditLogsQuery } from "./queries";
import { AuditSection } from "./components/audit-section";

export function AuditWorkspace(): React.JSX.Element {
  const t = useAdminNativeT();
  const { locale } = usePlatformI18n();
  const query = useAuditLogsQuery();
  return <AuditSection t={t} locale={locale} query={query} />;
}
