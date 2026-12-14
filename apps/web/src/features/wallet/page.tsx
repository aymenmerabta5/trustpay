"use client";
import type * as React from "react";
import { WalletWorkspace } from "./components/wallet-workspace";
import { useWalletPage } from "./use-wallet-page";

export function WalletPage(): React.JSX.Element {
  return <WalletWorkspace {...useWalletPage()} />;
}
