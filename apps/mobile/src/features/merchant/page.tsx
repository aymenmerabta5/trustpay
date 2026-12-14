"use client";
import type * as React from "react";
import { MerchantWorkspace } from "./components/merchant-workspace";
import { useMerchantWorkspace } from "./use-merchant-workspace";

export function MerchantPage(): React.JSX.Element {
  return <MerchantWorkspace {...useMerchantWorkspace()} />;
}
