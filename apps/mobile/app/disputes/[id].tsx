"use client";
import type * as React from "react";
import { useLocalSearchParams } from "expo-router";
import { DisputeDetailPage } from "@/features/disputes/page";

export default function DisputeDetailRoute(): React.JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DisputeDetailPage disputeId={id ?? ""} />;
}
