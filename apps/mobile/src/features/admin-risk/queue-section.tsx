"use client";
import type * as React from "react";
import { View } from "react-native";
import { ModelQueue } from "./components/model-queue";
import { ModelReviewPanel } from "./components/model-review-panel";
import { useQueueReview } from "./use-queue-review";

/** Analyst-queue tab controller: owns the queue workflow, renders prop views. */
export function QueueSection(): React.JSX.Element {
  const model = useQueueReview();
  return (
    <View className="gap-4">
      <ModelQueue model={model} />
      <ModelReviewPanel model={model} />
    </View>
  );
}
