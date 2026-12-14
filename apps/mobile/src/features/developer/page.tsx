"use client";
import type * as React from "react";
import { DeveloperWorkspace } from "./components/developer-workspace";
import { StatementsWorkspace } from "./components/statements-workspace";
import { useDeveloperWorkspace } from "./use-developer-workspace";
import { useStatementsWorkspace } from "./use-statements-workspace";

export function DeveloperPage(): React.JSX.Element {
  return <DeveloperWorkspace {...useDeveloperWorkspace()} />;
}

export function StatementsPage(): React.JSX.Element {
  return <StatementsWorkspace {...useStatementsWorkspace()} />;
}
