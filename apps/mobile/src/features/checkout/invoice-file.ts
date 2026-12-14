import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

/** Safe, user-facing PDF file name for an invoice number. */
export function invoicePdfFileName(invoiceNumber: string): string {
  const normalized = invoiceNumber.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  return `trustpay-invoice-${normalized.slice(0, 80) || "invoice"}.pdf`;
}

/**
 * Writes the invoice PDF bytes to the cache directory and opens the OS share
 * sheet. Returns "unavailable" on platforms without a sharing API (web).
 */
export async function shareInvoicePdfFile(
  bytes: Uint8Array,
  fileName: string,
  dialogTitle: string,
): Promise<"shared" | "unavailable"> {
  if (!(await Sharing.isAvailableAsync())) return "unavailable";
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  await Sharing.shareAsync(file.uri, {
    mimeType: "application/pdf",
    UTI: "com.adobe.pdf",
    dialogTitle,
  });
  return "shared";
}
