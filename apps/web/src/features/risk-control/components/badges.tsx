"use client";

import type * as React from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { severityLabelKey, severityTone, type RiskControlTone } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskControlEventSeverity } from "../types";

const TONE_CLASSES: Record<RiskControlTone, string> = {
  neutral: "border-border bg-card text-muted-foreground",
  info: "border-primary/20 bg-primary/10 text-primary",
  success: "border-success/25 bg-success/10 text-success",
  warning: "border-warning/30 bg-warning/10 text-warning",
  danger: "border-destructive/25 bg-destructive/10 text-destructive",
  muted: "border-transparent bg-muted text-muted-foreground",
};

export interface ToneBadgeProps {
  tone: RiskControlTone;
  children: React.ReactNode;
  className?: string;
}

/** Text label first: severity/status is never conveyed by color alone. */
export function ToneBadge({ tone, children, className }: ToneBadgeProps): React.JSX.Element {
  return (
    <Badge
      variant={tone === "danger" ? "destructive" : "outline"}
      className={cn(TONE_CLASSES[tone], className)}
    >
      {children}
    </Badge>
  );
}

export function SeverityBadge({
  severity,
  translate,
}: {
  severity: RiskControlEventSeverity;
  translate: RiskControlTranslate;
}): React.JSX.Element {
  return (
    <ToneBadge tone={severityTone(severity)}>{translate(severityLabelKey(severity))}</ToneBadge>
  );
}
