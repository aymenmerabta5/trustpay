"use client";
import * as React from "react";
import { Linking } from "react-native";
import { useForm } from "@tanstack/react-form";
import { env } from "@repo/config/expo";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { useCopy } from "@/hooks/use-copy";
import { createProduct, deactivateProduct, updateProduct } from "./mutations";
import {
  formatMerchantAmountInput,
  merchantErrorKey,
  parseMerchantAmountMinor,
  paymentLinkPath,
} from "./model";
import { merchantErrorCode, useInvalidateMerchantQueries, type Product } from "./queries";
import { useMerchantT } from "./use-merchant-translations";

type ProductValues = {
  name: string;
  description: string;
  sku: string;
  currency: string;
  price: string;
};
type ProductEditValues = { name: string; description: string; price: string; status: string };

type ProductAction =
  | { kind: "create"; values: ProductValues }
  | { kind: "update"; productId: string; currency: string; values: ProductEditValues }
  | { kind: "deactivate"; productId: string };

function paymentLinkUrl(slug: string): string {
  return `${env.EXPO_PUBLIC_APP_URL.replace(/\/$/, "")}${paymentLinkPath(slug)}`;
}

/** Product CRUD + payment-link copy/open workflow. */
export function useMerchantProducts() {
  const t = useMerchantT();
  const invalidate = useInvalidateMerchantQueries();
  const copy = useCopy();
  const [productOpen, setProductOpen] = React.useState(false);
  const [editingProduct, setEditingProduct] = React.useState<Product | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = React.useState<string | null>(null);

  const productForm = useForm({
    defaultValues: {
      name: "",
      description: "",
      sku: "",
      currency: "DZD",
      price: "",
    } satisfies ProductValues,
    onSubmit: async ({ value }) => {
      setFormError(null);
      void mutation.run({ kind: "create", values: value });
    },
  });
  const productEditForm = useForm({
    defaultValues: {
      name: "",
      description: "",
      price: "",
      status: "active",
    } satisfies ProductEditValues,
    onSubmit: async ({ value }) => {
      if (!editingProduct) return;
      setFormError(null);
      void mutation.run({
        kind: "update",
        productId: editingProduct.id,
        currency: editingProduct.currency,
        values: value,
      });
    },
  });

  const mutation = useAuthOwnedMutation(
    async (action: ProductAction) => {
      if (action.kind === "create") {
        const priceMinor = parseMerchantAmountMinor(action.values.price, action.values.currency);
        if (priceMinor === null) throw new Error("invalid-amount");
        return await createProduct({
          name: action.values.name.trim(),
          ...(action.values.description.trim()
            ? { description: action.values.description.trim() }
            : {}),
          ...(action.values.sku.trim() ? { sku: action.values.sku.trim() } : {}),
          currency: action.values.currency,
          priceMinor,
        });
      }
      if (action.kind === "update") {
        const priceMinor = parseMerchantAmountMinor(action.values.price, action.currency);
        if (priceMinor === null) throw new Error("invalid-amount");
        return await updateProduct({
          productId: action.productId,
          name: action.values.name.trim(),
          ...(action.values.description.trim()
            ? { description: action.values.description.trim() }
            : {}),
          priceMinor,
          status: action.values.status as "active" | "inactive" | "archived",
        });
      }
      return await deactivateProduct(action.productId);
    },
    {
      onSuccess: async (_result, action, isCurrent) => {
        await invalidate();
        if (!isCurrent()) return;
        setFormError(null);
        if (action.kind === "create") {
          productForm.reset();
          setProductOpen(false);
        } else if (action.kind === "update") {
          setEditingProduct(null);
        }
      },
      onError: (error) => {
        if (error.message === "invalid-amount") {
          setFormError(t("errors.invalidAmount"));
          return;
        }
        const key = merchantErrorKey(merchantErrorCode(error));
        setFormError(key ? t(key) : t("errors.generic"));
      },
    },
  );

  function openEditProduct(product: Product): void {
    setFormError(null);
    productEditForm.setFieldValue("name", product.name);
    productEditForm.setFieldValue("description", product.description ?? "");
    productEditForm.setFieldValue(
      "price",
      formatMerchantAmountInput(product.priceMinor, product.currency),
    );
    productEditForm.setFieldValue("status", product.status);
    setEditingProduct(product);
  }

  function openCreateProduct(): void {
    setFormError(null);
    setProductOpen(true);
  }

  async function copyPaymentLink(slug: string): Promise<void> {
    const copied = await copy.copy(paymentLinkUrl(slug));
    setCopiedSlug(copied ? slug : null);
  }

  function openPaymentLink(slug: string): void {
    void Linking.openURL(paymentLinkUrl(slug));
  }

  return {
    productForm,
    productEditForm,
    productOpen,
    setProductOpen,
    editingProduct,
    setEditingProduct,
    formError,
    pending: mutation.isPending,
    copiedSlug: copy.copied ? copiedSlug : null,
    openCreateProduct,
    openEditProduct,
    copyPaymentLink: (slug: string) => void copyPaymentLink(slug),
    openPaymentLink,
    deactivateProduct: (productId: string) => {
      setFormError(null);
      void mutation.run({ kind: "deactivate", productId });
    },
  };
}

export type MerchantProductsModel = ReturnType<typeof useMerchantProducts>;
