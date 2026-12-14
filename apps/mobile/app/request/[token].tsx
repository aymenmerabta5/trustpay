"use client";

import type * as React from "react";
import { useLocalSearchParams } from "expo-router";
import { parseTrustpayToken } from "@/features/app-shell/deep-link-model";
import { PaymentRequestTokenPage } from "@/features/transfers/page";

/**
 * Request deep link (`trustpay://request/<token>`): replaces the Wave 1
 * app-shell placeholder. Route params are adapted here, then delegated to the
 * transfers feature screen, which owns loading, paying and declining.
 */
export default function RequestTokenRoute(): React.JSX.Element {
  const params = useLocalSearchParams<{ token?: string }>();
  const token = parseTrustpayToken(params.token) ?? "";
  return <PaymentRequestTokenPage token={token} />;
}
