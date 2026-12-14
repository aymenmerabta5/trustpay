"use client";

import type * as React from "react";
import { DeveloperWorkspace } from "./components/developer-workspace";
import { useDeveloperWorkspace } from "./use-developer-workspace";

export function DeveloperPage(): React.JSX.Element {
  return <DeveloperWorkspace {...useDeveloperWorkspace()} />;
}
