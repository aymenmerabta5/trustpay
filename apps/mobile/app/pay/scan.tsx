"use client";

import type * as React from "react";
import { CheckoutScanPage } from "@/features/checkout/page";

/**
 * QR entry screen (`/pay/scan`). Manual token entry + paste-link fallback
 * until `expo-camera` is added by the integrator (see features/checkout).
 */
export default function PayScanRoute(): React.JSX.Element {
  return <CheckoutScanPage />;
}
