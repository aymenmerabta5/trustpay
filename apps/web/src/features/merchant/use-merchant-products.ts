"use client";
import * as React from "react";
import { exponentForCurrency } from "@repo/kernel";
import { useTranslations } from "next-intl";
import { useAppForm } from "@/components/ui/form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { createProduct, deactivateProduct, updateProduct } from "./mutations";
import { merchantErrorKey, parseMerchantAmountMinor, paymentLinkPath } from "./model";
import { merchantErrorCode, useInvalidateMerchantQueries, type Product } from "./queries";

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

/** Product CRUD + payment-link copy workflow. */
export function useMerchantProducts() {
  const t = useTranslations("merchant");
  const invalidate = useInvalidateMerchantQueries();
  const [productOpen, setProductOpen] = React.useState(false);
  const [editingProduct, setEditingProduct] = React.useState<Product | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = React.useState<string | null>(null);

  const productForm = useAppForm({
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
  const productEditForm = useAppForm({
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
        setFormError(key ? t(key as never) : t("errors.generic"));
      },
    },
  );

  function openEditProduct(product: Product): void {
    setFormError(null);
    productEditForm.setFieldValue("name", product.name);
    productEditForm.setFieldValue("description", product.description ?? "");
    const exponentDigits = exponentForCurrency(product.currency);
    productEditForm.setFieldValue(
      "price",
      (product.priceMinor / 10 ** exponentDigits).toFixed(exponentDigits),
    );
    productEditForm.setFieldValue("status", product.status);
    setEditingProduct(product);
  }

  async function copyPaymentLink(slug: string): Promise<void> {
    try {
      const url = `${window.location.origin}${paymentLinkPath(slug)}`;
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      }
      setCopiedSlug(slug);
    } catch {
      setCopiedSlug(null);
    }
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
    copiedSlug,
    openEditProduct,
    copyPaymentLink: (slug: string) => void copyPaymentLink(slug),
    deactivateProduct: (productId: string) => {
      setFormError(null);
      void mutation.run({ kind: "deactivate", productId });
    },
  };
}

export type MerchantProductsModel = ReturnType<typeof useMerchantProducts>;
