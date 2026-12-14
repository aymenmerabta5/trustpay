import type * as React from "react";
import { useAdminIdentity, useAdminRefresh } from "./queries";
import { AdminView } from "./components/admin-view";

export function AdminScreen(): React.JSX.Element {
  const identity = useAdminIdentity();
  const { refreshing, refresh } = useAdminRefresh();
  return <AdminView identity={identity} refreshing={refreshing} refresh={refresh} />;
}
