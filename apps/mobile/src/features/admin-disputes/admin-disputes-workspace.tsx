import type * as React from "react";
import { useAdminDisputes } from "./use-admin-disputes";
import { AdminDisputesSection } from "./components/admin-disputes-section";

export function AdminDisputesWorkspace(): React.JSX.Element {
  const model = useAdminDisputes();
  return <AdminDisputesSection model={model} />;
}
