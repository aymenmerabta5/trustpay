import type * as React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { formatMarketingAmount } from "./format";

const activity = [
  { labelKey: "received", name: "Maya Chen", value: 45, direction: "in", status: "completed" },
  {
    labelKey: "merchantPayment",
    name: "Meridian Store",
    value: 18.25,
    direction: "out",
    status: "completed",
  },
  { labelKey: "transfer", name: "Bob Benali", value: 120, direction: "out", status: "pending" },
] as const;

export async function WalletActivity(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing.walletPreview");
  const locale = await getLocale();
  return (
    <div className="mt-5 border-t border-border bg-muted/30 px-5 pb-1.5 pt-4 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium">{t("activity")}</p>
        <p className="text-[11px] text-muted-foreground">{t("thisMonth")}</p>
      </div>
      <ul>
        {activity.map((row) => {
          const incoming = row.direction === "in";
          const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
          return (
            <li
              key={row.labelKey}
              className="flex items-center gap-3 border-b border-border/60 py-2.5 last:border-b-0"
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full border border-border bg-background text-muted-foreground">
                <Icon className="size-3.5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{t(row.labelKey)}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {row.name}
                  <span aria-hidden> · </span>
                  <span className={row.status === "pending" ? "text-warning" : undefined}>
                    {t(row.status)}
                  </span>
                </p>
              </div>
              <p
                dir="ltr"
                className={`shrink-0 text-xs font-medium tabular-nums ${incoming ? "text-success" : ""}`}
              >
                {incoming ? "+" : "−"}
                {formatMarketingAmount(row.value, "USD", locale)}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
