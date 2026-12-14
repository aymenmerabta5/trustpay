import type * as React from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BrandWordmark } from "@/components/brand-wordmark";

const linkClass =
  "rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export async function MarketingFooter(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing");
  const nav = await getTranslations("trustpay.nav");
  const productLinks = [
    { href: "/wallet", label: nav("wallet") },
    { href: "/send", label: nav("send") },
    { href: "/request", label: nav("request") },
    { href: "/pay", label: nav("pay") },
    { href: "/merchant", label: nav("merchant") },
  ];
  return (
    <footer className="border-t border-border py-10 sm:py-12">
      <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-sm">
          <Link
            href="/"
            aria-label="TrustPay"
            className="inline-flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <BrandWordmark />
          </Link>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{t("footerTagline")}</p>
        </div>

        <nav aria-label={t("footerProduct")}>
          <h2 className="text-xs font-medium text-muted-foreground">{t("footerProduct")}</h2>
          <ul className="mt-3 space-y-2">
            {productLinks.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label={t("footerAccount")}>
          <h2 className="text-xs font-medium text-muted-foreground">{t("footerAccount")}</h2>
          <ul className="mt-3 space-y-2">
            <li>
              <Link href="/auth/sign-in" className={linkClass}>
                {t("footerSignIn")}
              </Link>
            </li>
            <li>
              <Link href="/auth/sign-up" className={linkClass}>
                {t("footerSignUp")}
              </Link>
            </li>
          </ul>
        </nav>
      </div>

      <p className="mt-10 max-w-[90ch] border-t border-border pt-5 text-xs leading-5 text-muted-foreground">
        {t("footerDisclaimer")}
      </p>
    </footer>
  );
}
