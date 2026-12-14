import { orpcClient } from "@/lib/orpc";

export function createTopup(input: {
  amountMinor: number;
  currency: string;
  bankAccountId?: string;
  idempotencyKey: string;
}) {
  return orpcClient.payments.wallet.createTopup(input);
}

export function createWithdrawal(input: {
  amountMinor: number;
  currency: string;
  bankAccountId?: string;
  idempotencyKey: string;
}) {
  return orpcClient.payments.wallet.createWithdrawal(input);
}

export function addBankAccount(input: {
  label: string;
  accountNumberMasked: string;
  currency: string;
  isDefault?: boolean;
}) {
  return orpcClient.payments.wallet.addBankAccount(input);
}

export function removeBankAccount(bankAccountId: string) {
  return orpcClient.payments.wallet.removeBankAccount({ bankAccountId });
}
