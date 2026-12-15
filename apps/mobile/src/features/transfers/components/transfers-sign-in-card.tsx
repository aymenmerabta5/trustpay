"use client";

import type * as React from "react";
import { Link } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Signed-out state for the send/request screens. The web pages render their
 * forms to anonymous visitors, but a native unauthenticated session cannot own
 * a transfer, so the mobile surface offers the sign-in action instead of a
 * form whose submit would be discarded.
 */
export function TransfersSignInCard({ t }: { t: (key: string) => string }): React.JSX.Element {
  const insets = useSafeAreaInsets();
  return (
    <View
      className="flex-1 items-center justify-center bg-background p-5"
      style={{ paddingBottom: Math.max(insets.bottom, 20) }}
    >
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("auth.title")}</CardTitle>
          <CardDescription>{t("auth.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/auth/sign-in" asChild>
            <Button>{t("auth.signIn")}</Button>
          </Link>
        </CardContent>
      </Card>
    </View>
  );
}
