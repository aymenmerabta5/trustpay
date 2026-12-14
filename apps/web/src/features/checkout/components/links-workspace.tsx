"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { payUrlForToken } from "../models";
import type { CheckoutLinksWorkspace } from "../use-checkout-links";
import { LinkCard } from "./link-card";
import { LinkCreateForm } from "./link-create-form";
import { SessionsList } from "./sessions-list";

export function LinksWorkspace(ws: CheckoutLinksWorkspace): React.JSX.Element {
  const t = useTranslations("checkout");
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("links.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("links.description")}
        </p>
      </header>

      {ws.flow.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}
      {ws.linksError ? (
        <Alert variant="destructive">
          <AlertDescription>{ws.linksError}</AlertDescription>
        </Alert>
      ) : null}

      <LinkCreateForm ws={ws} />

      {ws.created ? (
        <Alert>
          <AlertTitle>{t("links.createdTitle")}</AlertTitle>
          <AlertDescription>
            <code dir="ltr" className="break-all">
              {payUrlForToken(ws.created.token ?? ws.created.slug)}
            </code>
          </AlertDescription>
        </Alert>
      ) : null}

      <section aria-label={t("links.listTitle")} className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("links.listTitle")}</h2>
        {ws.linksLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : ws.links.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("links.empty")}</EmptyTitle>
              <EmptyDescription>{t("links.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          ws.links.map((link) => <LinkCard key={link.id} ws={ws} link={link} />)
        )}
      </section>

      <SessionsList ws={ws} />
    </main>
  );
}
