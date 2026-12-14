"use client";

import type * as React from "react";
import { StatementsWorkspace } from "./components/statements-workspace";
import { useStatementsWorkspace } from "./use-statements-workspace";

export function StatementsPage(): React.JSX.Element {
  return <StatementsWorkspace {...useStatementsWorkspace()} />;
}
