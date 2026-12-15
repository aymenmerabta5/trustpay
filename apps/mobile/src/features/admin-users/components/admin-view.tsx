import type * as React from "react";
import type { AdminSection } from "../admin-sections";
import type { useAdminIdentity } from "../queries";
import { AdminConsole } from "./admin-console";
import { AdminGuardState } from "./admin-guard-state";

/** Prop-driven admin view: guard states, then the tab console. */
export function AdminView({
  identity,
  section,
  onSectionChange,
  refreshing,
  refresh,
}: {
  identity: ReturnType<typeof useAdminIdentity>;
  section: AdminSection;
  onSectionChange: (section: AdminSection) => void;
  refreshing: boolean;
  refresh: () => Promise<void>;
}): React.JSX.Element {
  if (identity.sessionPending || (identity.hasSession && identity.applicationPending)) {
    return <AdminGuardState state="loading" />;
  }
  if (identity.applicationError) {
    return <AdminGuardState state="error" onRetry={identity.retryApplication} />;
  }
  if (!identity.isAdmin) {
    return <AdminGuardState state="forbidden" />;
  }

  return (
    <AdminConsole
      section={section}
      onSectionChange={onSectionChange}
      refreshing={refreshing}
      refresh={refresh}
    />
  );
}
