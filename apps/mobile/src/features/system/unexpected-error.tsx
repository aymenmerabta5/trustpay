import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { useSystemError } from "./use-system-error";

/**
 * Mobile equivalent of the web `error.tsx` / `global-error.tsx` surfaces.
 * Export it as `ErrorBoundary` from a route (the root layout once the shared
 * routing file is updated) to catch unexpected render errors.
 */
export function UnexpectedErrorScreen({
  error,
  retry,
}: {
  error: Error;
  retry: () => void;
}): React.JSX.Element {
  const t = useTranslations("errors");
  useSystemError(error);
  return (
    <View className="flex-1 items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle aria-level={1} className="text-2xl tracking-tight">
            {t("unexpected.title")}
          </CardTitle>
          <CardDescription>{t("unexpected.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button onPress={retry}>
            <Text>{t("unexpected.retry")}</Text>
          </Button>
        </CardContent>
      </Card>
    </View>
  );
}
