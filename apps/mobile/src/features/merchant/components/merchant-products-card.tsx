"use client";
import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { formatMerchantAmount, paymentLinkPath } from "../model";
import type { Product } from "../queries";
import type { MerchantTranslator } from "../use-merchant-translations";

interface MerchantProductsCardProps {
  products: Product[];
  t: MerchantTranslator;
  locale: string;
}

export function MerchantProductsCard({
  products,
  t,
  locale,
}: MerchantProductsCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("products.title")}</CardTitle>
        <CardDescription>{t("products.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {products.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("products.empty")}</Text>
        ) : (
          products.map((product) => (
            <View key={product.id} className="gap-1 border-b pb-3 last:border-b-0">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="font-medium">{product.name}</Text>
                <Text className="font-semibold">
                  {formatMerchantAmount(product.priceMinor, product.currency, locale)}
                </Text>
              </View>
              {product.paymentLinkSlug ? (
                <Text className="text-xs text-muted-foreground">
                  {t("products.linkLabel")}: {paymentLinkPath(product.paymentLinkSlug)}
                </Text>
              ) : null}
              <Text className="text-xs text-muted-foreground">{product.status}</Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
