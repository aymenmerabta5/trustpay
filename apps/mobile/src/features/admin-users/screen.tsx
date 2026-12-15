import type * as React from "react";
import type { AdminSection } from "./admin-sections";
import { useAdminIdentity, useAdminRefresh } from "./queries";
import { useAdminSection } from "./use-admin-section";
import { AdminView } from "./components/admin-view";

export function AdminScreen({
  initialSection,
}: {
  initialSection?: AdminSection | null;
}): React.JSX.Element {
  const identity = useAdminIdentity();
  const { refreshing, refresh } = useAdminRefresh();
  const { section, setSection } = useAdminSection(initialSection);
  return (
    <AdminView
      identity={identity}
      section={section}
      onSectionChange={setSection}
      refreshing={refreshing}
      refresh={refresh}
    />
  );
}
