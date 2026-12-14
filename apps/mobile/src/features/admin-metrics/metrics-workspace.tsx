import type * as React from "react";
import { usePlatformI18n } from "@/lib/i18n";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { useAdminMetrics } from "./use-admin-metrics";
import { MetricsSection } from "./components/metrics-section";

export function MetricsWorkspace(): React.JSX.Element {
  const t = useAdminNativeT();
  const { locale } = usePlatformI18n();
  const model = useAdminMetrics();
  return <MetricsSection t={t} locale={locale} model={model} />;
}
