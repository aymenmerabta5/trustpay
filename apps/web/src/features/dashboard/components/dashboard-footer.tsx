"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";

export function DashboardFooter(): React.JSX.Element {
  const t = useTranslations("dashboard");

  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4 text-[10px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <Lock className="size-3" aria-hidden />
        {t("home.daylight.simulated")}
      </span>
      <span className="flex items-center gap-3">
        <Link
          href="/settings"
          className="font-medium text-foreground/70 underline decoration-border underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("home.daylight.footerSecurity")}
        </Link>
        <Link
          href="/transactions"
          className="font-medium text-foreground/70 underline decoration-border underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("home.daylight.footerActivity")}
        </Link>
      </span>
    </footer>
  );
}
