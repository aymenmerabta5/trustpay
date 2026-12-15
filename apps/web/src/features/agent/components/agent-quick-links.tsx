"use client";
import type * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useSurfaceTranslations } from "@/lib/translations";
import { AGENT_QUICK_LINKS } from "../models";

/**
 * Index of the features the guide talks about. The page renders a ruled list;
 * the floating panel uses a compact inline version.
 */
export function AgentQuickLinks({ compact = false }: { compact?: boolean }): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  if (compact) {
    return (
      <nav aria-label={t("quickLinksTitle")} className="flex flex-col gap-2">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {t("quickLinksTitle")}
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
          {AGENT_QUICK_LINKS.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="group inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                {t(`quickLinks.${item.key}`)}
                <ArrowUpRight
                  aria-hidden
                  className="size-3 text-muted-foreground/60 rtl:-scale-x-100"
                />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    );
  }
  return (
    <nav aria-label={t("quickLinksTitle")} className="flex flex-col gap-3">
      <div>
        <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          {t("quickLinksTitle")}
        </h2>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          {t("quickLinksDescription")}
        </p>
      </div>
      <ul className="border-t border-border">
        {AGENT_QUICK_LINKS.map((item, index) => (
          <li key={item.href} className="border-b border-border">
            <Link
              href={item.href}
              className="group flex items-baseline gap-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span
                aria-hidden
                className="w-5 shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/60"
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0 flex-1 text-sm font-medium">
                {t(`quickLinks.${item.key}`)}
              </span>
              <ArrowUpRight
                aria-hidden
                className="size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:-scale-x-100 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
              />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
