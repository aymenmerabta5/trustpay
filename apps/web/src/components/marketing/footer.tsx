import type * as React from "react";
import Link from "next/link";
import { getSurfaceTranslations } from "@/lib/translations.server";
import { getTranslations } from "next-intl/server";

export async function MarketingFooter(): Promise<React.JSX.Element> {
  const t = await getSurfaceTranslations("marketing");
  const tp = await getTranslations("trustpay.marketing");
  return (
    <footer className="flex flex-col gap-5 border-t border-border py-8 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1.5">
        <p className="text-sm text-muted-foreground">{tp("footerTagline")}</p>
        <p className="max-w-[65ch] text-xs leading-5 text-muted-foreground">
          {tp("footerDisclaimer")}
        </p>
      </div>
      <nav
        aria-label={t("preview.footerNavigation")}
        className="flex flex-wrap items-center gap-x-6 gap-y-3"
      >
        <Link
          href="/auth/sign-in"
          className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {t("footer.signIn")}
        </Link>
      </nav>
    </footer>
  );
}
