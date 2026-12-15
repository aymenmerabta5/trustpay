import { useCallback, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import { ADMIN_USERS_PAGE_SIZE } from "./model";

export interface AdminUsersFilters {
  search: string;
  page: number;
}

export const DEFAULT_ADMIN_USERS_FILTERS: AdminUsersFilters = { search: "", page: 1 };

export function useAdminIdentity() {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const application = useQuery(orpc.me.queryOptions({ enabled: Boolean(session?.user) }));
  const user = application.data?.user ?? null;
  const role = user?.role ?? "user";
  return {
    sessionPending,
    hasSession: Boolean(session?.user),
    applicationPending: application.isPending,
    applicationError: Boolean(session?.user) && application.isError,
    retryApplication: () => {
      void application.refetch();
    },
    isAdmin: (role === "admin" || role === "superAdmin") && user?.banned !== true,
  };
}

export function useAdminUsers(filters: AdminUsersFilters, isAdmin: boolean) {
  return useQuery(
    orpc.adminUsers.list.queryOptions({
      input: {
        search: filters.search.trim() || undefined,
        page: filters.page,
        limit: ADMIN_USERS_PAGE_SIZE,
      },
      enabled: isAdmin,
      placeholderData: keepPreviousData,
    }),
  );
}

export function adminUsersQueryKey() {
  return orpc.adminUsers.list.key({ type: "query" });
}

export function useAdminRefresh(): { refreshing: boolean; refresh: () => Promise<void> } {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await client.invalidateQueries();
    } finally {
      setRefreshing(false);
    }
  }, [client]);
  return { refreshing, refresh };
}
