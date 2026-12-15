"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LockKeyhole, MonitorSmartphone } from "lucide-react";

export function SecurityPanel({
  twoFactorEnabled,
  activeSessions,
  pending,
  unavailable,
}: {
  twoFactorEnabled: boolean;
  activeSessions: number;
  pending: boolean;
  unavailable: boolean;
}): React.JSX.Element {
  const t = useTranslations("dashboard");

  return (
    <section className="rounded-2xl border border-border bg-card px-4 pb-3.5 pt-3.5 shadow-surface">
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold tracking-[-0.005em] text-foreground">
          {t("home.daylight.securityTitle")}
        </h2>
        <Link
          href="/settings"
          className="text-[10px] font-semibold text-brand underline decoration-brand/40 underline-offset-[3px] hover:decoration-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("home.daylight.securityReview")}
        </Link>
      </header>

      {pending ? (
        <div className="mt-3 space-y-2" aria-busy="true">
          <div className="h-8 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
          <div className="h-8 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
        </div>
      ) : unavailable ? (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {t("home.daylight.securityUnavailable")}
        </p>
      ) : (
        <dl className="mt-1.5">
          <div className="flex items-center gap-2.5 border-t border-border/70 py-2 first:border-t-0">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <LockKeyhole className="size-3.5" aria-hidden />
            </span>
            <dt className="min-w-0 flex-1 truncate text-[11px] text-foreground">
              {t("home.daylight.twoFactor")}
            </dt>
            <dd
              className={
                twoFactorEnabled
                  ? "font-mono text-[9px] font-medium uppercase tracking-[0.06em] text-success"
                  : "font-mono text-[9px] font-medium uppercase tracking-[0.06em] text-muted-foreground"
              }
            >
              {twoFactorEnabled ? t("home.daylight.twoFactorOn") : t("home.daylight.twoFactorOff")}
            </dd>
          </div>
          <div className="flex items-center gap-2.5 border-t border-border/70 py-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <MonitorSmartphone className="size-3.5" aria-hidden />
            </span>
            <dt className="min-w-0 flex-1 truncate text-[11px] text-foreground">
              {t("home.daylight.sessions")}
            </dt>
            <dd className="font-mono text-[9px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
              {t("home.daylight.sessionsCount", { count: activeSessions })}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
