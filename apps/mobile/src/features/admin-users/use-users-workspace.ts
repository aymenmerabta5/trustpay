import { useState, type Dispatch, type SetStateAction } from "react";
import { useAdminUsers } from "./queries";
import { useAdminCreateForm, useAdminFilters } from "./use-admin-forms";
import { useAdminOperations } from "./use-admin-operations";

export interface UsersWorkspaceModel {
  createOpen: boolean;
  setCreateOpen: Dispatch<SetStateAction<boolean>>;
  filters: ReturnType<typeof useAdminFilters>;
  users: ReturnType<typeof useAdminUsers>;
  operations: ReturnType<typeof useAdminOperations>;
  create: ReturnType<typeof useAdminCreateForm>;
}

export function useUsersWorkspace(isAdmin: boolean): UsersWorkspaceModel {
  const [createOpen, setCreateOpen] = useState(false);
  const filters = useAdminFilters();
  const users = useAdminUsers(filters.filters, isAdmin);
  const operations = useAdminOperations();
  const create = useAdminCreateForm(operations, () => setCreateOpen(false));
  return { createOpen, setCreateOpen, filters, users, operations, create };
}
