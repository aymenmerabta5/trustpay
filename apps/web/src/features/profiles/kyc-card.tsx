"use client";
import type * as React from "react";
import { KycView } from "./components/kyc-view";
import { useKycWorkspace } from "./use-kyc-workspace";

export function TrustPayKycCard(): React.JSX.Element {
  const workspace = useKycWorkspace();
  return <KycView {...workspace} />;
}
