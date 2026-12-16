"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { isKnownDefenseLayer } from "../model";
import type { TierShowcaseDisposition } from "../tier-model";

export function CodeChips({
  codes,
  max = 12,
}: {
  codes: readonly string[];
  max?: number;
}): React.JSX.Element {
  const t = useTranslations("lab");
  if (codes.length === 0) {
    return <span className="text-muted-foreground">{t("tiers.none")}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {codes.slice(0, max).map((code) => (
        <code
          key={code}
          dir="ltr"
          className="rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-4 text-foreground"
        >
          {code}
        </code>
      ))}
    </div>
  );
}

export function LayerChips({ layers }: { layers: readonly string[] }): React.JSX.Element {
  const t = useTranslations("lab");
  if (layers.length === 0) {
    return <span className="text-muted-foreground">{t("tiers.none")}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {layers.map((layer) => (
        <Badge key={layer} variant="outline" className="font-normal">
          {isKnownDefenseLayer(layer) ? t(`layers.${layer}`) : layer}
        </Badge>
      ))}
    </div>
  );
}

export function DispositionBadge({
  disposition,
}: {
  disposition: TierShowcaseDisposition;
}): React.JSX.Element {
  const t = useTranslations("lab");
  const variant =
    disposition === "confirmed_fraud"
      ? "destructive"
      : disposition === "legitimate"
        ? "default"
        : "secondary";
  return <Badge variant={variant}>{t(`tiers.dispositions.${disposition}`)}</Badge>;
}

export function MetricTile({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="rounded-md border border-border bg-muted/40 px-2.5 py-2">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h4>
  );
}

export function LimitationNote({ codes }: { codes: readonly string[] }): React.JSX.Element | null {
  const t = useTranslations("lab");
  if (codes.length === 0) return null;
  return (
    <p className="text-xs leading-5 text-muted-foreground">
      {codes.map((code) => t(`tiers.limitations.${code}`)).join(" ")}
    </p>
  );
}
