import type * as React from "react";
import { useAdminIdentity } from "./queries";
import { AdminView } from "./components/admin-view";

export function AdminScreen(): React.JSX.Element {
  const identity = useAdminIdentity();
  return <AdminView identity={identity} />;
}
