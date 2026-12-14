"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { RecurringWorkspaceModel } from "../use-recurring";
import type { RefundReviewsModel } from "../use-refund-reviews";
import { RecurringForm } from "./recurring-form";
import { RecurringList } from "./recurring-list";
import { RefundReviewsList } from "./refund-reviews-list";

export function RecurringWorkspace({
  recurring,
  reviews,
}: {
  recurring: RecurringWorkspaceModel;
  reviews: RefundReviewsModel;
}): React.JSX.Element {
  const t = useTranslations("lifecycle");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("page.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("page.description")}
        </p>
      </header>

      {recurring.flow.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{recurring.flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      <RecurringForm ws={recurring} />
      <RecurringList ws={recurring} />
      <RefundReviewsList model={reviews} />
    </main>
  );
}
