"use client";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthScope,
  queryAuthScopeSignature,
  resolveRpcError,
  type QueryAuthScope,
} from "@/lib/query-client";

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

export interface Topup {
  id: string;
  walletId: string | null;
  bankAccountId: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  status: string;
  idempotencyKey: string;
  ledgerTransactionId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface Withdrawal {
  id: string;
  walletId: string | null;
  bankAccountId: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
  idempotencyKey: string;
  ledgerTransactionId: string | null;
  createdAt: string;
  completedAt: string | null;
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

export interface WalletActivityBucket {
  date: string;
  inflowMinor: number;
  outflowMinor: number;
  entries: number;
}

export interface WalletActivityKind {
  kind: string;
  inflowMinor: number;
  outflowMinor: number;
  count: number;
}

export interface WalletActivity {
  days: number;
  currency: string | null;
  buckets: WalletActivityBucket[];
  byKind: WalletActivityKind[];
  totalInflowMinor: number;
  totalOutflowMinor: number;
  entryCount: number;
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

export async function fetchWalletSummary(): Promise<WalletSummary> {
  return await orpcClient.payments.wallet.getSummary({});
}

export function useWalletSummary() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["summary"]),
    queryFn: fetchWalletSummary,
    enabled: enabledFor(queryClient),
  });
}

export async function fetchBankAccounts(): Promise<BankAccount[]> {
  const result = await orpcClient.payments.wallet.listBankAccounts({ limit: 50 });
  return result.items;
}

export function useBankAccounts() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["bank-accounts"]),
    queryFn: fetchBankAccounts,
    enabled: enabledFor(queryClient),
  });
}

export async function fetchWalletHolds(): Promise<WalletHold[]> {
  const result = await orpcClient.payments.wallet.listHolds({ limit: 50, status: "active" });
  return result.items;
}

export function useWalletHolds() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["holds"]),
    queryFn: fetchWalletHolds,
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
    ]),
    queryFn: ({ pageParam }) =>
      orpcClient.payments.wallet.listHistory({
        limit: pageSize,
        cursor: pageParam,
        kind: filters.kind || undefined,
        currency: filters.currency || undefined,
        from: filters.from ? new Date(filters.from).toISOString() : undefined,
        to: filters.to ? new Date(filters.to).toISOString() : undefined,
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

export function useWalletActivity(days = 30, currency?: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["activity", String(days), currency ?? ""]),
    queryFn: () => orpcClient.payments.wallet.getActivity({ days, currency }),
    enabled: enabledFor(queryClient),
  });
}

export async function invalidateWalletQueries(queryClient: QueryClient): Promise<void> {
  const keys = [
    ["summary"],
    ["bank-accounts"],
    ["holds"],
    ["history"],
    ["activity"],
    ["topups"],
    ["withdrawals"],
  ] as const;
  await Promise.all(
    keys.map((parts) =>
      queryClient.invalidateQueries({ queryKey: scopedKey(queryClient, [...parts]) }),
    ),
  );
}

/** Kept for scope-signature parity with the notifications feature pattern. */
export function walletScopeSignature(scope: WalletScope | null): string {
  return queryAuthScopeSignature(scope);
}

export function useInvalidateWalletQueries(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await invalidateWalletQueries(queryClient);
  };
}

/** Machine error code from an RPC failure (for i18n mapping in hooks). */
export function walletErrorCode(error: unknown): string {
  return resolveRpcError(error)?.applicationCode ?? "";
}
