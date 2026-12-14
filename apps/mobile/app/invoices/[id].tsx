"use client";

import type * as React from "react";
import { useLocalSearchParams } from "expo-router";
import { InvoiceWorkspacePage } from "@/features/checkout/page";

/**
 * Invoice detail (`/invoices/<id>`): the mobile counterpart of the web
 * checkout invoice page, including sharing the payment-scoped PDF.
 */
export default function InvoiceDetailRoute(): React.JSX.Element {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <InvoiceWorkspacePage invoiceId={id ?? ""} />;
}
