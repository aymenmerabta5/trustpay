import type * as React from "react";
import { useLocalSearchParams } from "expo-router";
import { adminSectionFromParam } from "@/features/admin-users/admin-sections";
import { AdminScreen } from "@/features/admin-users/screen";

/** Thin route: adapts `?section=` to the admin console's initial tab. */
export default function AdminRoute(): React.JSX.Element {
  const params = useLocalSearchParams<{ section?: string | string[] }>();
  return <AdminScreen initialSection={adminSectionFromParam(params.section)} />;
}
