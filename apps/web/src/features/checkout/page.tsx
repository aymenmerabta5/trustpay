"use client";

import type * as React from "react";
import { InvoiceWorkspaceView } from "./components/invoice-workspace";
import { LinksWorkspace } from "./components/links-workspace";
import { PayWorkspace } from "./components/pay-workspace";
import { useCheckoutLinks } from "./use-checkout-links";
import { useInvoiceWorkspace } from "./use-invoice";
import { usePayToken } from "./use-pay-token";

export function CheckoutLinksPage(): React.JSX.Element {
  return <LinksWorkspace {...useCheckoutLinks()} />;
}

export function PayTokenPage({ token }: { token: string }): React.JSX.Element {
  return <PayWorkspace {...usePayToken(token)} />;
}

export function CheckoutInvoicePage({ id }: { id: string }): React.JSX.Element {
  return <InvoiceWorkspaceView {...useInvoiceWorkspace(id)} />;
}
