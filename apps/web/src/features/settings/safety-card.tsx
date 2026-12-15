"use client";
import type * as React from "react";
import { SafetyView } from "./components/safety-view";
import { useSafetySettings } from "./use-safety-settings";

export function SafetyCard(): React.JSX.Element {
  const workspace = useSafetySettings();
  return <SafetyView {...workspace} />;
}
