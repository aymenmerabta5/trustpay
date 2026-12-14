"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeftRight, ReceiptText, Scale, Send, Settings, Wallet } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const ACTIONS = [
  {
    href: "/send",
    icon: Send,
    title: "home.quick.send",
    description: "home.quick.sendDescription",
  },
  {
    href: "/request",
    icon: ArrowLeftRight,
    title: "home.quick.request",
    description: "home.quick.requestDescription",
  },
  {
    href: "/wallet",
    icon: Wallet,
    title: "home.quick.wallet",
    description: "home.quick.walletDescription",
  },
  {
    href: "/transactions",
    icon: ReceiptText,
    title: "home.quick.transactions",
    description: "home.quick.transactionsDescription",
  },
  {
    href: "/disputes",
    icon: Scale,
    title: "home.quick.disputes",
    description: "home.quick.disputesDescription",
  },
  {
    href: "/settings",
    icon: Settings,
    title: "home.quick.settings",
    description: "home.quick.settingsDescription",
  },
] as const;

export function QuickActions(): React.JSX.Element {
  const t = useTranslations("dashboard");
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle as="h2">{t("home.quick.title")}</CardTitle>
        <CardDescription>{t("home.quick.description")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2">
        {ACTIONS.map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className="group flex min-w-0 items-start gap-3 rounded-lg border border-transparent p-3 transition-colors hover:border-border hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-brand-soft group-hover:text-brand">
              <action.icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{t(action.title)}</span>
              <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                {t(action.description)}
              </span>
            </span>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
