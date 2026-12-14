"use client";
import type * as React from "react";
import { SecurityView } from "./components/security-view";
import { useSecurityCenter } from "./use-security-center";

export function TrustPaySecurityCard(): React.JSX.Element {
  const workspace = useSecurityCenter();
  return <SecurityView {...workspace} />;
}
