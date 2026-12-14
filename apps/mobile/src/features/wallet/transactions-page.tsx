"use client";
import type * as React from "react";
import { TransactionsWorkspace } from "./components/transactions-workspace";
import { useTransactions } from "./use-transactions";

export function TransactionsPage(): React.JSX.Element {
  return <TransactionsWorkspace {...useTransactions()} />;
}
