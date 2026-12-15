"use client";
import type * as React from "react";
import { FraudMetrics } from "./components/fraud-metrics";
import { useFraudMetrics } from "./use-fraud-metrics";

/** Metrics tab controller: owns the metrics query, renders the prop view. */
export function MetricsSection(): React.JSX.Element {
  const model = useFraudMetrics();
  return <FraudMetrics model={model} />;
}
