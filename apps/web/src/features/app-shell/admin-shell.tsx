import type * as React from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowUpRight,
  BarChart3,
  FlaskConical,
  Scale,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { TRUSTPAY_ADMIN_NAVIGATION, RISK_CONTROL_ROUTE } from "@/features/trustpay-shell/routes";

const ADMIN_ICONS = {
  users: Users,
  risk: ShieldAlert,
  adminFraud: ShieldAlert,
  adminRiskRules: ShieldCheck,
  adminDisputes: Scale,
  adminLab: FlaskConical,
  adminMetrics: BarChart3,
  adminAudit: ScrollText,
} as const;

/**
 * TrustPay admin hub for `/admin` (Wave 1, A12): the single entry point for
 * administration. The primary workspace sidebar links here once instead of
 * duplicating every admin destination.
 */
export async function AdminShell(): Promise<React.JSX.Element> {
  const tShell = await getTranslations("trustpayShell");
  const tTrustpay = await getTranslations("trustpay");
  const tHeader = await getTranslations("header");
  const tAdminUsers = await getTranslations("adminUsers");
  const tRisk = await getTranslations("riskControl");

  const destinations = [
    {
      id: "risk",
      href: RISK_CONTROL_ROUTE,
      title: tRisk("overview.title"),
      description: tRisk("overview.description"),
    },
    {
      id: "users",
      href: "/admin/users",
      title: tHeader("users"),
      description: tAdminUsers("list.description"),
    },
    ...TRUSTPAY_ADMIN_NAVIGATION.map((entry) => ({
      id: entry.id,
      href: entry.href,
      title: tTrustpay(`nav.${entry.label}`),
      description: tShell(`routes.${entry.id}.description`),
    })),
  ];

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <header className="relative overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-surface sm:p-8">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--brand-soft),transparent_60%)]"
          />
          <div className="relative flex max-w-[65ch] flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">
              TrustPay
            </span>
            <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
              {tHeader("admin")}
            </h1>
            <p className="text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
              {tTrustpay("nav.adminSection")}
            </p>
          </div>
        </header>

        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {destinations.map((destination) => {
            const Icon = ADMIN_ICONS[destination.id as keyof typeof ADMIN_ICONS] ?? ShieldCheck;
            return (
              <li key={destination.href}>
                <Link
                  href={destination.href}
                  className="group flex h-full min-h-36 flex-col justify-between gap-5 rounded-xl border border-border bg-card p-5 shadow-surface transition-colors hover:border-brand/40 hover:bg-brand-soft/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-brand-soft group-hover:text-brand">
                    <Icon className="size-5" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                      {destination.title}
                      <ArrowUpRight
                        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:-rotate-90"
                        aria-hidden
                      />
                    </span>
                    <span className="mt-1 block text-sm leading-6 text-muted-foreground">
                      {destination.description}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <p className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">
          {tTrustpay("disclaimer")}
        </p>
      </div>
    </main>
  );
}
