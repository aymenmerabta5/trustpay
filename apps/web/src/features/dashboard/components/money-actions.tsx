"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { HandCoins, Plus, Send, Wallet } from "lucide-react";

const secondaryAction =
  "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground shadow-control transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function MoneyActions(): React.JSX.Element {
  const t = useTranslations("dashboard");

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <Link
        href="/send"
        className="flex min-h-14 flex-[1.3] items-center justify-center gap-2 rounded-xl bg-highlight px-4 text-sm font-bold tracking-[-0.01em] text-highlight-foreground shadow-control transition-colors hover:bg-highlight/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Send className="size-4 shrink-0 rtl:-scale-x-100" aria-hidden />
        {t("home.daylight.send")}
      </Link>
      <div className="flex flex-1 gap-2">
        <Link href="/request" className={secondaryAction}>
          <HandCoins className="size-4 shrink-0 text-brand" aria-hidden />
          {t("home.daylight.request")}
        </Link>
        <Link href="/wallet" className={secondaryAction}>
          <Plus className="size-4 shrink-0 text-brand" aria-hidden />
          {t("home.daylight.topup")}
        </Link>
      </div>
      <Link
        href="/wallet"
        className="flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border/80 px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-border hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Wallet className="size-3.5 shrink-0" aria-hidden />
        {t("home.daylight.wallet")}
      </Link>
    </div>
  );
}
