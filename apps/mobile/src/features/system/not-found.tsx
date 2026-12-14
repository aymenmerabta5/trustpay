import * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";

export function NotFoundScreen(): React.JSX.Element {
  const t = useTranslations("errors");
  return (
    <View className="flex-1 items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle aria-level={1} className="text-2xl tracking-tight">
            {t("notFoundTitle")}
          </CardTitle>
          <CardDescription>{t("notFoundDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/" asChild>
            <Button accessibilityLabel={t("backHome")} className="self-start">
              <Text>{t("backHome")}</Text>
            </Button>
          </Link>
        </CardContent>
      </Card>
    </View>
  );
}
