"use client";

import { useRouter, type Href } from "expo-router";

/**
 * Navigation actions owned by the checkout workflow.
 * Views receive these callbacks and stay declarative.
 */
export function useCheckoutNav() {
  const router = useRouter();
  return {
    openInvoice: (invoiceId: string) => {
      router.push(`/invoices/${invoiceId}` as Href);
    },
    reportProblem: () => {
      router.push("/disputes");
    },
    goBack: () => {
      if (router.canGoBack()) router.back();
      else router.replace("/pay" as Href);
    },
  };
}
