import type * as React from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { TRUSTPAY_ADMIN_NAVIGATION } from "@/features/trustpay-shell/routes";

/**
 * TrustPay admin shell for `/admin` (Wave 1, A12). Server-rendered link hub:
 * the existing user administration stays at `/admin/users` (linked first,
 * unchanged), followed by the TrustPay admin sections owned by their slices
 * (fraud/risk A08, disputes A09, lab A10, metrics/audit A12). No data
 * fetching — each destination renders its own guarded feature screen.
 */
export async function AdminShell(): Promise<React.JSX.Element> {
  const tShell = await getTranslations("trustpayShell");
  const tTrustpay = await getTranslations("trustpay");
  const tHeader = await getTranslations("header");
  const tAdminUsers = await getTranslations("adminUsers");

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <div className="flex flex-col items-start gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tHeader("admin")}</h1>
          <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
            {tTrustpay("nav.adminSection")}
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          <li>
            <Link
              href="/admin/users"
              className="block rounded-lg border border-border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="font-medium">{tHeader("users")}</span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {tAdminUsers("list.description")}
              </span>
            </Link>
          </li>
          {TRUSTPAY_ADMIN_NAVIGATION.map((entry) => (
            <li key={entry.href}>
              <Link
                href={entry.href}
                className="block rounded-lg border border-border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="font-medium">{tTrustpay(`nav.${entry.label}`)}</span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {tShell(`routes.${entry.id}.description`)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">
          {tTrustpay("disclaimer")}
        </p>
      </div>
    </main>
  );
}
