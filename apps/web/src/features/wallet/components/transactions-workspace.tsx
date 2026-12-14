"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { TransactionsModel } from "../use-transactions";
import { HistoryRow } from "./history-row";
import { TransactionsFilters } from "./transactions-filters";

export function TransactionsWorkspace(model: TransactionsModel): React.JSX.Element {
  const t = useTranslations("wallet");

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("transactions.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("transactions.description")}
        </p>
      </header>

      <TransactionsFilters {...model} />

      {model.loadError ? (
        <Alert variant="destructive">
          <AlertTitle>{model.loadError}</AlertTitle>
          <AlertDescription>
            <Button type="button" size="sm" variant="outline" onClick={model.refresh}>
              {t("wallet.retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <section aria-label={t("transactions.title")} aria-busy={model.refreshing}>
        {model.loading && model.items.length === 0 ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : model.items.length === 0 ? (
          model.loadError ? null : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("transactions.empty")}</EmptyTitle>
                <EmptyDescription>{t("transactions.emptyDescription")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
        ) : (
          <>
            <ul>
              {model.items.map((entry) => (
                <HistoryRow key={entry.id} entry={entry} />
              ))}
            </ul>
            {model.hasNextPage ? (
              <div className="flex justify-center pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={model.fetchingMore}
                  onClick={model.loadMore}
                >
                  {model.fetchingMore ? t("transactions.loadingMore") : t("transactions.loadMore")}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>
    </main>
  );
}
