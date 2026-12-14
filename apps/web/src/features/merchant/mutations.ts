import { orpcClient } from "@/lib/orpc";

export function createMerchant(input: {
  businessName: string;
  slug: string;
  email: string;
  currency?: string;
}) {
  return orpcClient.payments.merchant.createMerchant(input);
}

export function updateMerchant(input: {
  businessName?: string;
  email?: string;
  feeBps?: number;
  feeFixedMinor?: number;
}) {
  return orpcClient.payments.merchant.updateMerchant(input);
}

export function createProduct(input: {
  name: string;
  description?: string;
  sku?: string;
  currency: string;
  priceMinor: number;
}) {
  return orpcClient.payments.merchant.createProduct(input);
}

export function updateProduct(input: {
  productId: string;
  name?: string;
  description?: string;
  priceMinor?: number;
  status?: "active" | "inactive" | "archived";
}) {
  return orpcClient.payments.merchant.updateProduct(input);
}

export function deactivateProduct(productId: string) {
  return orpcClient.payments.merchant.deactivateProduct({ productId });
}

export function createInvoice(input: {
  payerUserId?: string;
  payerEmail?: string;
  productId?: string;
  currency: string;
  amountMinor: number;
  taxMinor?: number;
  idempotencyKey?: string;
}) {
  return orpcClient.payments.merchant.createInvoice(input);
}

export function issueInvoice(invoiceId: string) {
  return orpcClient.payments.merchant.issueInvoice({ invoiceId });
}

export function voidInvoice(invoiceId: string) {
  return orpcClient.payments.merchant.voidInvoice({ invoiceId });
}

export function payInvoice(input: { invoiceId: string; idempotencyKey: string }) {
  return orpcClient.payments.merchant.payInvoice(input);
}

export function requestPayout(input: {
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
}) {
  return orpcClient.payments.merchant.requestPayout(input);
}
