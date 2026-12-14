import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { Product } from "../queries";
import type { MerchantProductsModel } from "../use-merchant-products";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantErrorAlert } from "./merchant-error-alert";
import { MerchantProductRow } from "./merchant-product-row";

interface MerchantProductsCardProps {
  products: Product[];
  model: MerchantProductsModel;
  t: MerchantTranslator;
  locale: string;
}

export function MerchantProductsCard({
  products,
  model,
  t,
  locale,
}: MerchantProductsCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <CardTitle>{t("products.title")}</CardTitle>
            <CardDescription>{t("products.description")}</CardDescription>
          </View>
          <Button size="sm" disabled={model.pending} onPress={() => model.setProductOpen(true)}>
            <Text>{t("products.add")}</Text>
          </Button>
        </View>
      </CardHeader>
      <CardContent className="gap-3">
        <MerchantErrorAlert t={t} message={model.formError} />
        {products.length === 0 ? (
          <View className="gap-1">
            <Text className="font-medium">{t("products.empty")}</Text>
            <Text className="text-sm text-muted-foreground">{t("products.emptyDescription")}</Text>
          </View>
        ) : (
          products.map((product) => (
            <MerchantProductRow
              key={product.id}
              product={product}
              copied={model.copiedSlug === product.paymentLinkSlug}
              pending={model.pending}
              t={t}
              locale={locale}
              onCopy={model.copyPaymentLink}
              onOpenLink={model.openPaymentLink}
              onEdit={model.openEditProduct}
              onDeactivate={model.deactivateProduct}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}
