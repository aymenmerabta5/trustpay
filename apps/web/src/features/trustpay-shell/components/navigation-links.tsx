"use client";

import type * as React from "react";
import { Wallet, Send, Inbox, ReceiptText, CreditCard, Store, Repeat, Scale } from "lucide-react";
import { useTranslations } from "next-intl";
import { WorkspaceNavLink } from "@/components/workspace-nav-link";
import { TRUSTPAY_USER_NAVIGATION, type TrustpayNavigationEntry } from "../routes";

const TRUSTPAY_ICONS = {
  wallet: Wallet,
  send: Send,
  request: Inbox,
  transactions: ReceiptText,
  pay: CreditCard,
  merchant: Store,
  recurring: Repeat,
  disputes: Scale,
} as const;

type TrustpayNavTranslator = (key: TrustpayNavigationEntry["label"] | "section") => string;

function trustpayIsCurrent(pathname: string, href: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return normalized === href || normalized.startsWith(`${href}/`);
}

/**
 * TrustPay navigation section rendered inside the workspace sidebar.
 * Administrative destinations stay in the `/admin` hub instead of being
 * duplicated in the primary workspace navigation.
 */
export function TrustpayNavigation({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}): React.JSX.Element {
  const tTrustpay = useTranslations("trustpay.nav") as TrustpayNavTranslator;
  return (
    <>
      <p className="mb-1 mt-6 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
        {tTrustpay("section")}
      </p>
      {TRUSTPAY_USER_NAVIGATION.map((entry) => (
        <WorkspaceNavLink
          key={entry.href}
          href={entry.href}
          label={tTrustpay(entry.label)}
          icon={TRUSTPAY_ICONS[entry.id as keyof typeof TRUSTPAY_ICONS]}
          active={trustpayIsCurrent(pathname, entry.href)}
          onNavigate={onNavigate}
        />
      ))}
    </>
  );
}
