"use client";

import type * as React from "react";
import { CheckoutLinksPage } from "@/features/checkout/page";

/**
 * Payment hub (`/pay`): merchant payment links, QR codes and recent
 * checkout sessions, mirroring the web `/pay` workspace on mobile.
 */
export default function PayIndexRoute(): React.JSX.Element {
  return <CheckoutLinksPage />;
}
