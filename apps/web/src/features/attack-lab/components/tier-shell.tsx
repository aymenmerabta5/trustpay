"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface TierShellProps {
  tier: number;
  name: string;
  role: string;
  description: string;
  mode: "live" | "simulated";
  className?: string;
  children: React.ReactNode;
}

/** Shared frame for one tier card in the Tier 0 -> Tier 4 ladder. */
export function TierShell(props: TierShellProps): React.JSX.Element {
  const t = useTranslations("lab");
  return (
    <Card
      className={cn(
        "flex min-w-0 flex-col",
        props.mode === "simulated" && "border-dashed",
        props.className,
      )}
    >
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="outline" className="font-mono" dir="ltr">
            Tier {props.tier}
          </Badge>
          <Badge variant={props.mode === "live" ? "default" : "secondary"}>
            {t(props.mode === "live" ? "tiers.modeLive" : "tiers.modeSimulated")}
          </Badge>
        </div>
        <CardTitle className="text-lg">{props.name}</CardTitle>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {props.role}
        </p>
        <CardDescription>{props.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3 text-sm">{props.children}</CardContent>
    </Card>
  );
}

export function TierNotRun(): React.JSX.Element {
  const t = useTranslations("lab");
  return <p className="text-sm text-muted-foreground">{t("tiers.notRunCard")}</p>;
}
