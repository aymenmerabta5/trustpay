"use client";
import type * as React from "react";
import { useLocalSearchParams } from "expo-router";
import { TransactionDetailPage } from "@/features/wallet/transaction-detail-page";

export default function TransactionDetailRoute(): React.JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TransactionDetailPage transactionId={id ?? ""} />;
}
