import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope, type QueryAuthScope } from "@/lib/query-client";

export type WalletScope = QueryAuthScope;

export interface WalletBalance {
  walletId: string;
  currency: string;
  balanceMinor: number;
  heldMinor: number;
  availableMinor: number;
  status: string;
}

export interface WalletSummary {
  wallets: WalletBalance[];
  totalHeldMinorByCurrency: { currency: string; heldMinor: number }[];
}

export interface BankAccount {
  id: string;
  label: string;
  accountNumberMasked: string;
  currency: string;
  status: string;
  isDefault: boolean;
  createdAt: string;
}

export interface WalletHold {
  id: string;
  walletId: string;
  currency: string;
  amountMinor: number;
  status: string;
  reason: string;
  expiresAt: string | null;
  releasedAt: string | null;
  capturedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HistoryEntry {
  id: string;
  transactionId: string;
  walletId: string;
  kind: string;
  currency: string;
  amountMinor: number;
  balanceAfterMinor: number;
  createdAt: string;
}

export interface TransactionDetail {
  transactionId: string;
  kind: string;
  currency: string;
  createdAt: string;
  referenceType: string | null;
  referenceId: string | null;
  actorUserId: string | null;
  ownAmountMinor: number;
  entries: {
    id: string;
    walletId: string;
    currency: string;
    amountMinor: number;
    entryKind: string;
    balanceAfterMinor: number;
    isOwn: boolean;
  }[];
}

export interface HistoryFilters {
  kind?: string;
  currency?: string;
  /** Inclusive ISO datetime bounds for the entry date. */
  from?: string;
  to?: string;
}

function scopedKey(queryClient: QueryClient, parts: readonly string[]) {
  const scope = currentQueryAuthScope(queryClient);
  return scope
    ? authScopedQueryKey(scope, ["wallet", ...parts])
    : (["auth", "anonymous", "wallet", ...parts] as const);
}

function enabledFor(queryClient: QueryClient): boolean {
  return currentQueryAuthScope(queryClient) !== null;
}

/**
 * Session gate for the wallet surfaces. The wallet queries stay disabled while
 * signed out, so views must branch on this instead of rendering a permanent
 * pending skeleton.
 */
export function useWalletSessionState() {
  const { user, isPending, error } = useAuth();
  return { signedIn: Boolean(user), isPending, error: error ? true : false };
}

export function useWalletSummary() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["summary"]),
    queryFn: () => orpcClient.payments.wallet.getSummary({}),
    enabled: enabledFor(queryClient),
  });
}

export function useBankAccounts() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["bank-accounts"]),
    queryFn: async () => (await orpcClient.payments.wallet.listBankAccounts({ limit: 50 })).items,
    enabled: enabledFor(queryClient),
  });
}

export function useWalletHolds() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["holds"]),
    queryFn: async () =>
      (await orpcClient.payments.wallet.listHolds({ limit: 50, status: "active" })).items,
    enabled: enabledFor(queryClient),
  });
}

export function useHistory(filters: HistoryFilters, pageSize = 20) {
  const queryClient = useQueryClient();
  return useInfiniteQuery({
    queryKey: scopedKey(queryClient, [
      "history",
      filters.kind ?? "",
      filters.currency ?? "",
      filters.from ?? "",
      filters.to ?? "",
      String(pageSize),
    ]),
    queryFn: ({ pageParam }) =>
      orpcClient.payments.wallet.listHistory({
        limit: pageSize,
        cursor: pageParam,
        kind: filters.kind || undefined,
        currency: filters.currency || undefined,
        from: filters.from,
        to: filters.to,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: enabledFor(queryClient),
  });
}

export function useTransactionDetail(transactionId: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["transaction", transactionId]),
    queryFn: () => orpcClient.payments.wallet.getTransaction({ transactionId }),
    enabled: enabledFor(queryClient) && transactionId.length > 0,
  });
}

export function useInvalidateWalletQueries(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await invalidateWalletQueries(queryClient);
  };
}

/** Machine error code from an RPC failure (for i18n mapping in hooks). */
export function walletErrorCode(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 3; depth += 1) {
    if (!current || typeof current !== "object") return "";
    const record = current as {
      code?: unknown;
      data?: { code?: unknown };
      cause?: unknown;
    };
    if (typeof record.code === "string") {
      return typeof record.data?.code === "string" ? record.data.code : record.code;
    }
    current = record.cause;
  }
  return "";
}

export async function invalidateWalletQueries(queryClient: QueryClient): Promise<void> {
  const partsList: readonly (readonly string[])[] = [
    ["summary"],
    ["bank-accounts"],
    ["holds"],
    ["history"],
    ["activity"],
  ];
  await Promise.all(
    partsList.map((parts) =>
      queryClient.invalidateQueries({ queryKey: scopedKey(queryClient, parts) }),
    ),
  );
}
