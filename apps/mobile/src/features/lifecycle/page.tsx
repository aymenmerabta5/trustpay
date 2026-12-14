"use client";

import type * as React from "react";
import { RecurringWorkspace } from "./components/recurring-workspace";
import { useLifecycleT } from "./use-lifecycle-translations";
import { useRecurring } from "./use-recurring";

export function RecurringPage(): React.JSX.Element {
  const t = useLifecycleT();
  return <RecurringWorkspace {...useRecurring()} t={t} />;
}
