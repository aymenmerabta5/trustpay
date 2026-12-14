"use client";
import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatWalletAmount, formatWalletDate } from "../model";
import type { HistoryEntry } from "../queries";

export function HistoryRow({ entry }: { entry: HistoryEntry }): React.JSX.Element {
  const t = useTranslations("wallet");
  const locale = useLocale();
  const kindKey = `kinds.${entry.kind}` as "kinds.topup";
  return (
    <li>
      <Link
        href={`/transactions/${entry.transactionId}`}
        className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex min-w-0 flex-col">
          <span className="font-medium">{t(kindKey)}</span>
          <span className="text-sm text-muted-foreground">
            {formatWalletDate(entry.createdAt, locale)}
          </span>
        </div>
        <span className="font-medium" dir="ltr">
          {entry.amountMinor >= 0 ? "+" : ""}
          {formatWalletAmount(entry.amountMinor, entry.currency, locale)}
        </span>
      </Link>
    </li>
  );
}
