"use client";
import type * as React from "react";
import { useFraudScorer } from "./use-fraud-scorer";
import { PaymentScorer } from "./components/payment-scorer";

/** Scorer tab controller: owns the scoring workflow, renders the prop view. */
export function ScorerSection(): React.JSX.Element {
  const model = useFraudScorer();
  return <PaymentScorer model={model} />;
}
