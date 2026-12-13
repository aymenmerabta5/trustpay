import { useCallback, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthScope,
  queryAuthScopeSignature,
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
  hydrating = false,
) {
  const canonicalScope = currentQueryAuthScope(queryClient);
  const scope = canonicalScope ?? (hydrating ? (initialScope ?? null) : null);
  const initialData =
    initialScope && queryAuthScopeSignature(scope) === queryAuthScopeSignature(initialScope)
      ? initialItems
      : undefined;
  return {
    queryKey: scope
      ? authScopedQueryKey(scope, ["notifications", "inbox"])
      : ["auth", "anonymous", "notifications"],
    queryFn: listNotificationInbox,
    enabled: canonicalScope !== null,
    ...(initialData === undefined ? {} : { initialData }),
  };
}

export async function invalidateNotificationInbox(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({
    queryKey: notificationInboxQueryOptions(queryClient).queryKey,
  });
}

const subscribeToHydration = () => () => undefined;
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function useNotificationInbox(
  initialItems?: NotificationItem[],
  initialScope?: NotificationScope,
) {
  const hydrated = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot);
  return useQuery(
    notificationInboxQueryOptions(useQueryClient(), initialItems, initialScope, !hydrated),
  );
}

export function useInvalidateNotificationInbox(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => invalidateNotificationInbox(queryClient), [queryClient]);
}
