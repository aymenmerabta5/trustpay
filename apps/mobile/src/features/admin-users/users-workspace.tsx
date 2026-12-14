import type * as React from "react";
import { useUsersWorkspace } from "./use-users-workspace";
import { UsersSection } from "./components/users-section";

export function UsersWorkspace({ isAdmin }: { isAdmin: boolean }): React.JSX.Element {
  const model = useUsersWorkspace(isAdmin);
  return <UsersSection {...model} />;
}
