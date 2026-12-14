"use client";
import type * as React from "react";
import Link from "next/link";
import { ArrowUpRight, FileText, Inbox, Send, ShieldAlert, Store, Wallet } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSurfaceTranslations } from "@/lib/translations";
import { AGENT_QUICK_LINKS, type AgentQuickLink } from "../models";

const QUICK_LINK_ICONS: Record<
  AgentQuickLink["key"],
  React.ComponentType<{ className?: string }>
> = {
  wallet: Wallet,
  send: Send,
  request: Inbox,
  merchant: Store,
  disputes: ShieldAlert,
  statements: FileText,
};

/**
 * Shortcut list to the features the guide talks about. `compact` renders a
 * two-column chip grid for the floating panel instead of a full card.
 */
export function AgentQuickLinks({ compact = false }: { compact?: boolean }): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  if (compact) {
    return (
      <nav aria-label={t("quickLinksTitle")} className="grid grid-cols-2 gap-2">
        {AGENT_QUICK_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex min-w-0 items-center justify-between gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="truncate">{t(`quickLinks.${item.key}`)}</span>
            <ArrowUpRight className="size-3.5 shrink-0 rtl:-scale-x-100" aria-hidden />
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <Card className="rounded-2xl border-border/80 shadow-surface">
      <CardHeader className="p-5">
        <CardTitle as="h2" className="text-base">
          {t("quickLinksTitle")}
        </CardTitle>
        <CardDescription>{t("quickLinksDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-0.5 px-3 pb-3">
        {AGENT_QUICK_LINKS.map((item) => {
          const Icon = QUICK_LINK_ICONS[item.key];
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-center gap-3 rounded-xl px-2 py-2 text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-brand-soft group-hover:text-brand">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">
                {t(`quickLinks.${item.key}`)}
              </span>
              <ArrowUpRight
                className="size-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:-scale-x-100"
                aria-hidden
              />
            </Link>
          );
        })}
      </CardContent>
    </Card>
  );
}
