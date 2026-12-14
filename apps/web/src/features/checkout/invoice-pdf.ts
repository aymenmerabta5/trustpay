import type { InvoiceData } from "@repo/pdf";
import { exponentForCurrency, type InvoiceItem } from "./models";

/** Builds the invoice PDF template payload from an invoice DTO. */
export function buildInvoicePdfData(invoice: InvoiceItem, merchantLabel: string): InvoiceData {
  const exponent = exponentForCurrency(invoice.currency);
  const grossMajor = invoice.amountMinor / 10 ** exponent;
  return {
    invoiceNumber: invoice.number,
    issuedAt: new Date(invoice.paidAt ?? invoice.createdAt),
    dueDate: invoice.dueAt ? new Date(invoice.dueAt) : null,
    from: { name: merchantLabel },
    to: {
      name: invoice.payerEmail ?? invoice.payerUserId ?? "TrustPay buyer",
      email: invoice.payerEmail ?? undefined,
    },
    items: [
      {
        description: `TrustPay checkout ${invoice.number}`,
        quantity: 1,
        unitPrice: grossMajor,
      },
    ],
    currency: invoice.currency,
    notes: `Simulated purchase invoice. Fee ${invoice.feeMinor} ${invoice.currency} minor units; merchant net ${invoice.netMinor}.`,
  };
}
