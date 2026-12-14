"use client";
import type * as React from "react";
import { WalletWorkspace } from "./components/wallet-workspace";
import { useWalletWorkspace } from "./use-wallet-workspace";

export function WalletPage(): React.JSX.Element {
  return <WalletWorkspace {...useWalletWorkspace()} />;
}
