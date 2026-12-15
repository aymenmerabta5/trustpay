"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { safetyErrorCode } from "../model";

/** One destructive alert for a failed safety action; renders nothing without an error. */
export function SafetyErrorAlert({
  title,
  error,
}: {
  title: string;
  error: unknown;
}): React.JSX.Element | null {
  if (!error) return null;
  const code = safetyErrorCode(error);
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {code ?? (error instanceof Error ? error.message : title)}
      </AlertDescription>
    </Alert>
  );
}
