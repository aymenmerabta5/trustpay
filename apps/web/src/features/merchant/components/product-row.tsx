"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMerchantAmount, paymentLinkPath } from "../model";
import type { Product } from "../queries";

interface ProductRowProps {
  product: Product;
  copied: boolean;
  pending: boolean;
  onCopy(slug: string): void;
  onEdit(product: Product): void;
  onDeactivate(productId: string): void;
}

export function ProductRow({
  product,
  copied,
  pending,
  onCopy,
  onEdit,
  onDeactivate,
}: ProductRowProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const locale = useLocale();
  const slug = product.paymentLinkSlug;
  const statusLabel =
    product.status === "active"
      ? t("products.statusActive")
      : product.status === "archived"
        ? t("products.statusArchived")
        : t("products.statusInactive");

  return (
    <li className="flex flex-col gap-3 border-b py-4 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <span className="font-medium">{product.name}</span>
          {product.description ? (
            <span className="text-sm text-muted-foreground">{product.description}</span>
          ) : null}
          {product.sku ? (
            <span className="text-xs text-muted-foreground" dir="ltr">
              {t("products.skuLabel")}: {product.sku}
            </span>
          ) : null}
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="font-semibold tracking-tight">
            {formatMerchantAmount(product.priceMinor, product.currency, locale)}
          </span>
          <Badge variant="secondary">{statusLabel}</Badge>
        </div>
      </div>
      {slug ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{t("products.linkLabel")}</span>
          <a
            href={paymentLinkPath(slug)}
            className="text-sm font-medium underline underline-offset-4"
            dir="ltr"
          >
            {paymentLinkPath(slug)}
          </a>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => onCopy(slug)}
          >
            {copied ? t("products.copied") : t("products.copy")}
          </Button>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">{t("products.linkHint")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => onEdit(product)}
        >
          {t("products.edit")}
        </Button>
        {product.status === "active" ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => onDeactivate(product.id)}
          >
            {t("products.deactivate")}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
