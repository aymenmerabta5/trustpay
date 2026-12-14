"use client";
import type * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSurfaceTranslations } from "@/lib/translations";
import { AGENT_QUICK_LINKS } from "../models";

export function AgentQuickLinks(): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="text-base">
          {t("quickLinksTitle")}
        </CardTitle>
        <CardDescription>{t("quickLinksDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {AGENT_QUICK_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="min-w-0 truncate font-medium">{t(`quickLinks.${item.key}`)}</span>
            <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
