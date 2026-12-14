import type * as React from "react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { TrustpayShellRoute } from "./routes";

/**
 * Wave 0 placeholder screen for every TrustPay route. Slice agents replace
 * this screen with their real feature screen; the route files under
 * `src/app/...` keep delegating to the feature folder. No data fetching.
 */
export async function TrustpayShellPlaceholder({
  route,
  detail,
}: {
  route: TrustpayShellRoute;
  detail?: string;
}): Promise<React.JSX.Element> {
  const tShell = await getTranslations("trustpayShell");
  const tTrustpay = await getTranslations("trustpay");
  const title = tShell(`routes.${route}.title`);
  const description = tShell(`routes.${route}.description`);
  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <div className="flex flex-col items-start gap-3">
          <Badge variant="secondary" className="bg-brand-soft text-brand">
            {tShell("badge")}
          </Badge>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            {description}
          </p>
          {detail ? (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{tShell("detailLabel")}</span>{" "}
              <code dir="ltr" className="break-all text-foreground">
                {detail}
              </code>
            </p>
          ) : null}
        </div>
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{tShell("emptyTitle")}</EmptyTitle>
            <EmptyDescription>{tShell("emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
        <p className="text-xs leading-5 text-muted-foreground">{tShell("fragmentNote")}</p>
        <p className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">
          {tTrustpay("disclaimer")}
        </p>
      </div>
    </main>
  );
}
