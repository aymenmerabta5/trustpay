import "server-only";
import { createElement } from "react";
import { type NextRequest, NextResponse } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { createContext, getInvoiceForContext } from "@repo/api";
import { InvoiceTemplate, PdfRenderBusyError, renderPdfToBuffer } from "@repo/pdf";
import { buildInvoicePdfData } from "@/features/checkout/invoice-pdf";

function invoiceErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

function safeFileName(value: string): string {
  const normalized = value.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  return normalized.slice(0, 80) || "invoice";
}

/** Payment-scoped invoice PDF. Only the authorized invoice is rendered. */
export async function GET(
  request: NextRequest,
  routeContext: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await routeContext.params;
  try {
    const context = await createContext(request.headers);
    if (!context.user?.id) {
      return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401 });
    }

    const invoice = await getInvoiceForContext(context, id);
    const [t, locale] = await Promise.all([getTranslations("checkout"), getLocale()]);
    const data = buildInvoicePdfData(invoice, t("invoice.merchant"));
    const buffer = await renderPdfToBuffer(createElement(InvoiceTemplate, { data, locale }));

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="trustpay-invoice-${safeFileName(invoice.number)}.pdf"`,
        "Content-Type": "application/pdf",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof PdfRenderBusyError) {
      return NextResponse.json(
        { code: "PDF_BUSY" },
        { status: 429, headers: { "Retry-After": "2" } },
      );
    }

    const code = invoiceErrorCode(error);
    if (code === "MERCHANT_UNAUTHENTICATED") {
      return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401 });
    }
    if (code === "MERCHANT_FORBIDDEN") {
      return NextResponse.json({ code: "FORBIDDEN" }, { status: 403 });
    }
    if (code === "MERCHANT_INVOICE_NOT_FOUND" || code === "MERCHANT_NOT_FOUND") {
      return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });
    }

    console.error("[invoice-pdf] generation failed", {
      invoiceId: id,
      error: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json({ code: "PDF_GENERATION_FAILED" }, { status: 500 });
  }
}
