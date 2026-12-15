import { useCallback, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthGeneration,
  currentQueryAuthScope,
  queryAuthScopeSignature,
  subscribeQueryAuthGeneration,
  type QueryAuthScope,
} from "@/lib/query-client";

export type NotificationScope = QueryAuthScope;

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  createdAt: string;
  readAt: string | null;
}

export async function listNotificationInbox(): Promise<NotificationItem[]> {
  const result = await orpcClient.notifications.listInbox({ limit: 50, unreadOnly: false });
  return result.items;
}

export function notificationInboxQueryOptions(
  queryClient: QueryClient,
  initialItems?: NotificationItem[],
  initialScope?: NotificationScope,
) {
  const scope = currentQueryAuthScope(queryClient);
  const initialData =
    initialScope && queryAuthScopeSignature(scope) === queryAuthScopeSignature(initialScope)
      ? initialItems
      : undefined;
  return {
    queryKey: scope
      ? authScopedQueryKey(scope, ["notifications", "inbox"])
      : ["auth", "anonymous", "notifications"],
    queryFn: listNotificationInbox,
    enabled: scope !== null,
    ...(initialData === undefined ? {} : { initialData }),
  };
}

export async function invalidateNotificationInbox(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({
    queryKey: notificationInboxQueryOptions(queryClient).queryKey,
  });
}

export function useNotificationInbox(
  initialItems?: NotificationItem[],
  initialScope?: NotificationScope,
) {
  return useQuery(notificationInboxQueryOptions(useQueryClient(), initialItems, initialScope));
}

export function useInvalidateNotificationInbox(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => invalidateNotificationInbox(queryClient), [queryClient]);
}

/**
 * Reactive auth generation for ownership-aware effects. Query-library access
 * stays in this adapter; workflow hooks depend on the returned generation.
 */
export function useQueryAuthGeneration(): number {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (changed: () => void) => subscribeQueryAuthGeneration(queryClient, changed),
    [queryClient],
  );
  const snapshot = useCallback(() => currentQueryAuthGeneration(queryClient), [queryClient]);
  return useSyncExternalStore(subscribe, snapshot, () => 0);
}
