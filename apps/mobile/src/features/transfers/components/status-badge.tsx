"use client";

import type * as React from "react";
import { Badge } from "@/components/ui/badge";
import { statusTranslationKey } from "../models";

/** Localised status pill; unknown server statuses fall back to their raw value. */
export function StatusBadge({
  status,
  t,
  className,
}: {
  status: string;
  t: (key: string) => string;
  className?: string;
}): React.JSX.Element {
  const key = statusTranslationKey(status);
  return (
    <Badge variant="secondary" className={className}>
      {key ? t(key) : status}
    </Badge>
  );
}
