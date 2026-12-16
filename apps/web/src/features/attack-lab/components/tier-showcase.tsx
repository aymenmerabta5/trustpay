"use client";
import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatLabDate } from "../model";
import type { TierShowcase } from "../tier-model";
import { Tier0Card } from "./tier0-card";
import { Tier1Card } from "./tier1-card";
import { Tier2Card } from "./tier2-card";
import { Tier3Card } from "./tier3-card";
import { Tier4Card } from "./tier4-card";

export interface TierShowcaseProps {
  showcase: TierShowcase | null;
  loading: boolean;
  pending: boolean;
  loadError: boolean;
  error: string | null;
  onRun: () => void;
  onRefresh: () => void;
  onDismissError: () => void;
}

const PREVIEW_TIERS = [0, 1, 2, 3, 4] as const;

/** Tier 0 -> Tier 4 layered-defense ladder for `/admin/lab`. */
export function TierShowcase(props: TierShowcaseProps): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  const { showcase } = props;
  return (
    <section aria-labelledby="tier-showcase-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="tier-showcase-title" className="text-2xl font-semibold tracking-tight">
            {t("tiers.title")}
          </h2>
          <Badge variant="outline">{t("tiers.modeSimulated")}</Badge>
        </div>
        <p className="max-w-[75ch] text-sm leading-6 text-muted-foreground">
          {t("tiers.description")}
        </p>
        <p className="max-w-[75ch] text-xs leading-5 text-muted-foreground">
          {t("tiers.simulatedNote")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={props.pending || props.loading} onClick={props.onRun}>
            {props.pending ? t("tiers.running") : t("tiers.runButton")}
          </Button>
          <Link href="/risk" className={buttonVariants({ variant: "outline" })}>
            {t("tiers.missionControl")}
          </Link>
          {showcase ? (
            <span className="text-xs text-muted-foreground">
              {t("tiers.updatedAt", { date: formatLabDate(showcase.createdAt, locale) })}
            </span>
          ) : null}
        </div>
      </div>

      {props.loadError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("tiers.loadErrorTitle")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{t("tiers.loadErrorDescription")}</span>
            <Button type="button" size="sm" variant="outline" onClick={props.onRefresh}>
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {props.error ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errorTitle")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{props.error}</span>
            <Button type="button" size="sm" variant="ghost" onClick={props.onDismissError}>
              {t("tiers.dismiss")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {props.loading && !showcase ? (
        <p className="text-sm text-muted-foreground">{t("tiers.loading")}</p>
      ) : !showcase ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("tiers.notRunTitle")}</CardTitle>
            <CardDescription>{t("tiers.notRunDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {PREVIEW_TIERS.map((tier) => (
                <li key={tier} className="rounded-md border border-dashed border-border p-3">
                  <Badge variant="outline" className="font-mono" dir="ltr">
                    Tier {tier}
                  </Badge>
                  <p className="mt-2 text-sm font-medium">{t(`tiers.tier${tier}.name` as never)}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {t(`tiers.tier${tier}.role` as never)}
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Tier0Card data={showcase.result.tier0} />
          <Tier1Card data={showcase.result.tier1} />
          <Tier2Card data={showcase.result.tier2} />
          <Tier3Card data={showcase.result.tier3} />
          <Tier4Card data={showcase.result.tier4} />
        </div>
      )}
    </section>
  );
}
