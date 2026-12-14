import { Stack } from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { useMemo } from "react";
import { makeNativeQueryClient, nativeQueryCacheScope } from "@/lib/query-client";
import { useOfflineSync } from "@/hooks/use-offline";

import { PushNotificationObserver } from "@/hooks/use-push";
import { PlatformI18nProvider, useTranslations } from "@/lib/i18n";
import { authClient } from "@/lib/auth-client";
import { Header } from "@/components/header";
import { ActivityIndicator, View } from "react-native";
import { useCanonicalQueryAuthScope } from "@/lib/query-auth-scope";
import { orpcClient } from "@/lib/orpc";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { BiometricGate } from "@/features/biometric/components/biometric-gate";
import { useBiometricGate } from "@/features/biometric/use-biometric-gate";
import { PushTokenRegistrar } from "@/features/notifications/push-token-registrar";

const readCurrentApplication = () => orpcClient.me();

function AppNavigation() {
  const t = useTranslations("navigation");
  const trustpayT = useTranslations("trustpay");
  const commonT = useTranslations("common");
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const queryClient = useMemo(() => makeNativeQueryClient(), []);
  const canonical = useCanonicalQueryAuthScope(
    queryClient,
    session,
    sessionPending,
    readCurrentApplication,
  );
  const isAuthenticated = canonical.scope !== null;
  const biometricGate = useBiometricGate(isAuthenticated);
  const cacheScope =
    canonical.isPending || canonical.error ? null : nativeQueryCacheScope(canonical.scope);
  const { isRestoring } = useOfflineSync(queryClient, cacheScope);
  if (canonical.error)
    return (
      <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
        <Text accessibilityRole="alert">{commonT("error")}</Text>
        <Button onPress={canonical.retry}>
          <Text>{commonT("retry")}</Text>
        </Button>
      </View>
    );
  if (canonical.isPending || isRestoring)
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel={commonT("loading")} />
      </View>
    );

  return (
    <QueryClientProvider client={queryClient}>
      <BiometricGate gate={biometricGate}>
        <Stack screenOptions={{ header: () => <Header /> }}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="2fa" options={{ title: t("twoFactor") }} />
          <Stack.Protected guard={!isAuthenticated}>
            <Stack.Screen name="auth" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={isAuthenticated}>
            <Stack.Screen name="dashboard" options={{ title: t("dashboard") }} />
            <Stack.Screen name="settings" options={{ title: t("settings") }} />
            <Stack.Screen name="workspace" options={{ title: t("workspace") }} />
            <Stack.Screen name="admin" options={{ title: t("admin") }} />

            <Stack.Screen name="agent" options={{ title: t("agent") }} />
            <Stack.Screen name="notifications" options={{ title: t("notifications") }} />
            <Stack.Screen name="jobs" options={{ title: t("jobs") }} />
            {/* Wave 1 deep-link shells (A12); A04/A05 replace the screens. */}
            <Stack.Screen name="pay/[token]" options={{ title: trustpayT("nav.pay") }} />
            <Stack.Screen name="request/[token]" options={{ title: trustpayT("nav.request") }} />
          </Stack.Protected>
        </Stack>
      </BiometricGate>
      <PushNotificationObserver />
      <PushTokenRegistrar enabled={isAuthenticated} />
      <StatusBar style="auto" />
    </QueryClientProvider>
  );
}

export function ExpoRootLayout() {
  const app = <AppNavigation />;
  const analyticsApp = app;
  const instrumentedApp = <PlatformI18nProvider>{analyticsApp}</PlatformI18nProvider>;

  return instrumentedApp;
}
