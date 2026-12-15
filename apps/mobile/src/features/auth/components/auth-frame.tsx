import type * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Separator } from "@/components/ui/separator";
import { Text } from "@/components/ui/text";
import { LocaleSwitcher } from "@/lib/i18n";

export function AuthFrame({
  kicker,
  title,
  description,
  children,
  footer,
}: {
  kicker?: string;
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}): React.JSX.Element {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-grow items-center justify-center px-4 sm:px-6"
          contentContainerStyle={{
            paddingTop: Math.max(insets.top, 16),
            paddingBottom: Math.max(insets.bottom, 16),
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          <View className="w-full max-w-[32rem] self-center gap-5">
            <View className="flex-row justify-end">
              <LocaleSwitcher />
            </View>
            <View className="gap-1">
              {kicker ? (
                <Text className="text-sm font-medium text-muted-foreground">{kicker}</Text>
              ) : null}
              <Text accessibilityRole="header" className="text-2xl font-bold tracking-tight">
                {title}
              </Text>
              <Text className="text-sm text-muted-foreground">{description}</Text>
            </View>
            {children}
            {footer}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Labeled rule between alternative authentication methods. */
export function AuthDivider({ label }: { label: string }): React.JSX.Element {
  return (
    <View className="flex-row items-center gap-3">
      <Separator className="flex-1" />
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Separator className="flex-1" />
    </View>
  );
}
