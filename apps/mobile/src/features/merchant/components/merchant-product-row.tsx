import type * as React from "react";
import { Pressable, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { formatMerchantAmount, paymentLinkPath, productStatusKey } from "../model";
import type { Product } from "../queries";
import type { MerchantTranslator } from "../use-merchant-translations";

interface MerchantProductRowProps {
  product: Product;
  copied: boolean;
  pending: boolean;
  t: MerchantTranslator;
  locale: string;
  onCopy(slug: string): void;
  onOpenLink(slug: string): void;
  onEdit(product: Product): void;
  onDeactivate(productId: string): void;
}

export function MerchantProductRow({
  product,
  copied,
  pending,
  t,
  locale,
  onCopy,
  onOpenLink,
  onEdit,
  onDeactivate,
}: MerchantProductRowProps): React.JSX.Element {
  const slug = product.paymentLinkSlug;
  return (
    <View className="gap-2 rounded-xl border border-border p-3">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-1">
          <Text className="font-medium">{product.name}</Text>
          {product.description ? (
            <Text className="text-sm text-muted-foreground">{product.description}</Text>
          ) : null}
          {product.sku ? (
            <Text className="text-xs text-muted-foreground" style={{ writingDirection: "ltr" }}>
              {t("products.skuLabel")}: {product.sku}
            </Text>
          ) : null}
        </View>
        <View className="items-end gap-1">
          <Text className="font-semibold">
            {formatMerchantAmount(product.priceMinor, product.currency, locale)}
          </Text>
          <Badge variant="secondary">{t(productStatusKey(product.status))}</Badge>
        </View>
      </View>
      {slug ? (
        <View className="gap-2">
          <Text className="text-xs text-muted-foreground">{t("products.linkLabel")}</Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("products.openLink") + ": " + paymentLinkPath(slug)}
            className="min-h-11 justify-center"
            onPress={() => onOpenLink(slug)}
          >
            <Text className="text-sm font-medium underline" style={{ writingDirection: "ltr" }}>
              {paymentLinkPath(slug)}
            </Text>
          </Pressable>
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={pending}
            onPress={() => onCopy(slug)}
          >
            <Text>{copied ? t("products.copied") : t("products.copy")}</Text>
          </Button>
        </View>
      ) : null}
      <Text className="text-xs text-muted-foreground">{t("products.linkHint")}</Text>
      <View className="flex-row flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={pending} onPress={() => onEdit(product)}>
          <Text>{t("products.edit")}</Text>
        </Button>
        {product.status === "active" ? (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onPress={() => onDeactivate(product.id)}
          >
            <Text>{t("products.deactivate")}</Text>
          </Button>
        ) : null}
      </View>
    </View>
  );
}
