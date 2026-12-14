"use client";

import type * as React from "react";
import { PayWorkspace } from "./components/pay-workspace";
import { ScanWorkspace } from "./components/scan-workspace";
import { usePayToken } from "./use-pay-token";
import { useQrScan } from "./use-qr-scan";

export function PayTokenPage({ token }: { token: string }): React.JSX.Element {
  return <PayWorkspace {...usePayToken(token)} />;
}

export function CheckoutScanPage(): React.JSX.Element {
  return <ScanWorkspace {...useQrScan()} />;
}
