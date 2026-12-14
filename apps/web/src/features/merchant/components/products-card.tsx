"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { Product } from "../queries";
import { ProductRow } from "./product-row";

interface ProductsCardProps {
  products: Product[];
  copiedSlug: string | null;
  pending: boolean;
  error: string | null;
  onAdd(): void;
  onCopy(slug: string): void;
  onEdit(product: Product): void;
  onDeactivate(productId: string): void;
}

export function ProductsCard({
  products,
  copiedSlug,
  pending,
  error,
  onAdd,
  onCopy,
  onEdit,
  onDeactivate,
}: ProductsCardProps): React.JSX.Element {
  const t = useTranslations("merchant");

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle as="h2">{t("products.title")}</CardTitle>
            <CardDescription>{t("products.description")}</CardDescription>
          </div>
          <Button type="button" disabled={pending} onClick={onAdd}>
            {t("products.add")}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>{t("dialogs.errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {products.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("products.empty")}</EmptyTitle>
              <EmptyDescription>{t("products.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul>
            {products.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                copied={copiedSlug === product.paymentLinkSlug}
                pending={pending}
                onCopy={onCopy}
                onEdit={onEdit}
                onDeactivate={onDeactivate}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
