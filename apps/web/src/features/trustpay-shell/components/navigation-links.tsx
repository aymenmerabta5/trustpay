"use client";

import type * as React from "react";
import Link from "next/link";
import {
  Wallet,
  Send,
  Inbox,
  ReceiptText,
  CreditCard,
  Store,
  Repeat,
  Scale,
  ShieldAlert,
  ShieldCheck,
  FlaskConical,
  BarChart3,
  ScrollText,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  TRUSTPAY_ADMIN_NAVIGATION,
  TRUSTPAY_USER_NAVIGATION,
  type TrustpayNavigationEntry,
} from "../routes";

const TRUSTPAY_ICONS = {
  wallet: Wallet,
  send: Send,
  request: Inbox,
  transactions: ReceiptText,
  pay: CreditCard,
  merchant: Store,
  recurring: Repeat,
  disputes: Scale,
  adminFraud: ShieldAlert,
  adminRiskRules: ShieldCheck,
  adminDisputes: Scale,
  adminLab: FlaskConical,
  adminMetrics: BarChart3,
  adminAudit: ScrollText,
} as const;

type TrustpayNavTranslator = (
  key: TrustpayNavigationEntry["label"] | "section" | "adminSection",
) => string;

function trustpayIsCurrent(pathname: string, href: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return normalized === href || normalized.startsWith(`${href}/`);
}

function NavigationLinks({
  entries,
  pathname,
  onNavigate,
  tTrustpay,
}: {
  entries: readonly TrustpayNavigationEntry[];
  pathname: string;
  onNavigate?: () => void;
  tTrustpay: TrustpayNavTranslator;
}): React.JSX.Element {
  return (
    <>
      {entries.map((entry) => {
        const Icon = TRUSTPAY_ICONS[entry.id as keyof typeof TRUSTPAY_ICONS];
        const active = trustpayIsCurrent(pathname, entry.href);
        return (
          <Link
            key={entry.href}
            href={entry.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={
              "flex min-h-10 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
              (active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground")
            }
          >
            <Icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="min-w-0 break-words">{tTrustpay(entry.label)}</span>
          </Link>
        );
      })}
    </>
  );
}

/**
 * TrustPay navigation section rendered inside the workspace sidebar.
 * Admin entries render only when `isAdmin` (the caller applies the same
 * role guard as the existing workspace Admin entry).
 */
export function TrustpayNavigation({
  pathname,
  onNavigate,
  isAdmin,
}: {
  pathname: string;
  onNavigate?: () => void;
  isAdmin: boolean;
}): React.JSX.Element {
  const tTrustpay = useTranslations("trustpay.nav") as TrustpayNavTranslator;
  return (
    <>
      <p className="mt-4 px-3 text-xs font-medium text-muted-foreground">{tTrustpay("section")}</p>
      <NavigationLinks
        entries={TRUSTPAY_USER_NAVIGATION}
        pathname={pathname}
        onNavigate={onNavigate}
        tTrustpay={tTrustpay}
      />
      {isAdmin ? (
        <>
          <p className="mt-4 px-3 text-xs font-medium text-muted-foreground">
            {tTrustpay("adminSection")}
          </p>
          <NavigationLinks
            entries={TRUSTPAY_ADMIN_NAVIGATION}
            pathname={pathname}
            onNavigate={onNavigate}
            tTrustpay={tTrustpay}
          />
        </>
      ) : null}
    </>
  );
}
