"use client";

import type * as React from "react";
import { useLocalSearchParams } from "expo-router";
import { parseTrustpayToken } from "@/features/app-shell/deep-link-model";
import { parseCheckoutToken, routeParamValue } from "@/features/checkout/models";
import { PayTokenPage } from "@/features/checkout/page";

/**
 * Checkout deep link (`trustpay://pay/<token>`, Wave 2 A05): replaces the
 * A12 shell. Route params are adapted here, then delegated to the checkout
 * feature screen. The A12 token parser is reused for bare tokens, with the
 * checkout parser as a fallback for pasted full URLs.
 */
export default function PayTokenRoute(): React.JSX.Element {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const rawToken = routeParamValue(params.token);
  const token = parseTrustpayToken(rawToken) ?? parseCheckoutToken(rawToken) ?? "";
  return <PayTokenPage key={token} token={token} />;
}
