"use client";
import type * as React from "react";
import { MIN_PAYOUT_MINOR } from "../model";
import type { MerchantDataModel } from "../use-merchant-data";
import type { MerchantInvoicesModel } from "../use-merchant-invoices";
import type { MerchantPayoutsModel } from "../use-merchant-payouts";
import type { MerchantProductsModel } from "../use-merchant-products";
import type { MerchantProfileModel } from "../use-merchant-profile";
import { InvoiceDialog } from "./invoice-dialog";
import { PayoutDialog } from "./payout-dialog";
import { ProductCreateDialog } from "./product-create-dialog";
import { ProductEditDialog } from "./product-edit-dialog";
import { ProfileDialog } from "./profile-dialog";

interface MerchantDialogsProps {
  data: MerchantDataModel;
  profile: MerchantProfileModel;
  products: MerchantProductsModel;
  invoices: MerchantInvoicesModel;
  payouts: MerchantPayoutsModel;
}

export function MerchantDialogs({
  data,
  profile,
  products,
  invoices,
  payouts,
}: MerchantDialogsProps): React.JSX.Element {
  return (
    <>
      <ProfileDialog
        open={profile.profileOpen}
        onOpenChange={profile.setProfileOpen}
        form={profile.profileForm}
        pending={profile.pending}
        error={profile.profileOpen ? profile.formError : null}
      />
      <ProductCreateDialog
        open={products.productOpen}
        onOpenChange={products.setProductOpen}
        form={products.productForm}
        pending={products.pending}
        error={products.productOpen ? products.formError : null}
      />
      <ProductEditDialog
        open={products.editingProduct !== null}
        onOpenChange={(open) => {
          if (!open) products.setEditingProduct(null);
        }}
        form={products.productEditForm}
        pending={products.pending}
        error={products.editingProduct ? products.formError : null}
      />
      <InvoiceDialog
        open={invoices.invoiceOpen}
        onOpenChange={invoices.setInvoiceOpen}
        form={invoices.invoiceForm}
        products={data.products}
        feePreview={invoices.feePreview}
        pending={invoices.pending}
        error={invoices.invoiceOpen ? invoices.formError : null}
      />
      <PayoutDialog
        open={payouts.payoutOpen}
        onOpenChange={payouts.setPayoutOpen}
        form={payouts.payoutForm}
        minPayoutMinor={MIN_PAYOUT_MINOR}
        pending={payouts.pending}
        error={payouts.payoutOpen ? payouts.formError : null}
      />
    </>
  );
}
