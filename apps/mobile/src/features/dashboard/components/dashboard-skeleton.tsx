import type * as React from "react";
import { View } from "react-native";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslations } from "@/lib/i18n";

export function DashboardSkeleton(): React.JSX.Element {
  const t = useTranslations("common");
  return (
    <View className="flex-1 gap-4 bg-background p-5" accessibilityLabel={t("loading")} aria-busy>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-48 w-full rounded-xl" />
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-40 w-full rounded-xl" />
    </View>
  );
}
