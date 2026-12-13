"use client";
import type * as React from "react";
import { JobWorkspace } from "./components/job-workspace";
import { useJobWorkspace } from "./use-job-workspace";
export function JobsPage(): React.JSX.Element {
  return <JobWorkspace {...useJobWorkspace()} />;
}
