"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { MerchantDataModel } from "../use-merchant-data";
import type { MerchantInvoicesModel } from "../use-merchant-invoices";
import type { MerchantPayoutsModel } from "../use-merchant-payouts";
import type { MerchantProductsModel } from "../use-merchant-products";
import type { MerchantProfileModel } from "../use-merchant-profile";
import { InvoicesCard } from "./invoices-card";
import { MerchantDialogs } from "./merchant-dialogs";
import { OnboardingForm } from "./onboarding-form";
import { PayoutsCard } from "./payouts-card";
import { ProductsCard } from "./products-card";
import { ProfileCard } from "./profile-card";

interface MerchantWorkspaceProps {
  data: MerchantDataModel;
  profile: MerchantProfileModel;
  products: MerchantProductsModel;
  invoices: MerchantInvoicesModel;
  payouts: MerchantPayoutsModel;
}

export function MerchantWorkspace({
  data,
  profile,
  products,
  invoices,
  payouts,
}: MerchantWorkspaceProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const merchant = data.merchant;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">{t("description")}</p>
      </header>

      {data.loadError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("unavailable")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{t("unavailableDescription")}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={data.refreshing}
              onClick={data.refresh}
            >
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {data.loading && !merchant ? (
        <div className="grid gap-4" aria-busy="true">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : !merchant ? (
        <OnboardingForm
          form={profile.onboardingForm}
          pending={profile.pending}
          error={profile.formError}
        />
      ) : (
        <>
          <ProfileCard
            merchant={merchant}
            pending={profile.pending}
            error={profile.formError}
            onEdit={() => profile.openProfileDialog(merchant)}
          />
          <ProductsCard
            products={data.products}
            copiedSlug={products.copiedSlug}
            pending={products.pending}
            error={products.formError}
            onAdd={() => products.setProductOpen(true)}
            onCopy={products.copyPaymentLink}
            onEdit={products.openEditProduct}
            onDeactivate={products.deactivateProduct}
          />
          <InvoicesCard
            invoices={data.invoices}
            canPayInvoice={invoices.canPayInvoice}
            pending={invoices.pending}
            error={invoices.formError}
            onCreate={() => invoices.setInvoiceOpen(true)}
            onIssue={invoices.issueInvoice}
            onVoid={invoices.voidInvoice}
            onPay={invoices.payInvoice}
          />
          <PayoutsCard
            payouts={data.payouts}
            pending={payouts.pending}
            onPayoutNow={() => payouts.setPayoutOpen(true)}
          />
        </>
      )}

      <MerchantDialogs
        data={data}
        profile={profile}
        products={products}
        invoices={invoices}
        payouts={payouts}
      />
    </main>
  );
}
