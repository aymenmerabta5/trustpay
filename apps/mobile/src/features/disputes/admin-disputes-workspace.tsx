import type * as React from "react";
import { useAdminDisputes } from "./use-admin-disputes";
import { AdminDisputesSection } from "./components/admin-disputes-section";

export function AdminDisputesWorkspace({ t }: { t: (key: string) => string }): React.JSX.Element {
  const model = useAdminDisputes();
  return <AdminDisputesSection t={t} model={model} />;
}
