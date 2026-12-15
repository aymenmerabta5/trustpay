import { Stack } from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { useMemo } from "react";
import { ActivityIndicator, View } from "react-native";
import { useUniwind, useCSSVariable } from "uniwind";
import { makeNativeQueryClient, nativeQueryCacheScope } from "@/lib/query-client";
import { useOfflineSync } from "@/hooks/use-offline";

import { PushNotificationObserver } from "@/hooks/use-push";
import { PlatformI18nProvider, useTranslations } from "@/lib/i18n";
import { authClient } from "@/lib/auth-client";
import { Header } from "@/components/header";
import { BrandWordmark } from "@/components/brand-wordmark";
import { useCanonicalQueryAuthScope } from "@/lib/query-auth-scope";
import { orpcClient } from "@/lib/orpc";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { BiometricGate } from "@/features/biometric/components/biometric-gate";
import { useBiometricGate } from "@/features/biometric/use-biometric-gate";
import { PushTokenRegistrar } from "@/features/notifications/push-token-registrar";
import { statusBarStyleFor } from "@/features/app-shell/theme";
import { useApplyStoredShellTheme } from "@/features/app-shell/use-shell-theme";
import { PrimaryTabBar } from "@/features/app-shell/primary-tab-bar";
import { useMaintenanceGate } from "@/features/app-shell/use-maintenance-gate";
import { MaintenanceScreen } from "@/features/system/maintenance-screen";

const readCurrentApplication = () => orpcClient.me();

function AppNavigation() {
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
  useApplyStoredShellTheme();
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
      <View className="flex-1 items-center justify-center gap-4 bg-background">
        <BrandWordmark />
        <ActivityIndicator accessibilityLabel={commonT("loading")} />
      </View>
    );

  return (
    <QueryClientProvider client={queryClient}>
      <BiometricGate gate={biometricGate}>
        <ShellRoutes isAuthenticated={isAuthenticated} />
      </BiometricGate>
      <PushNotificationObserver />
      <PushTokenRegistrar enabled={isAuthenticated} />
    </QueryClientProvider>
  );
}

/**
 * In-app maintenance gate: mirrors the web proxy by showing the maintenance
 * screen while the deployment is unavailable, except for administrators.
 */
function ShellRoutes({ isAuthenticated }: { isAuthenticated: boolean }): React.JSX.Element {
  const t = useTranslations("navigation");
  const shellT = useTranslations("appShell");
  const maintenance = useMaintenanceGate();
  const backgroundColor = useCSSVariable("--background");
  if (maintenance.showMaintenance)
    return (
      <View className="flex-1 bg-background">
        <MaintenanceScreen />
      </View>
    );
  return (
    <View className="flex-1 bg-background">
      <Stack
        screenOptions={{
          header: () => <Header />,
          // Screens own their surface color; the stack card uses the resolved
          // theme canvas so transitions never flash the default white.
          contentStyle: {
            backgroundColor: typeof backgroundColor === "string" ? backgroundColor : "transparent",
          },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="2fa" />
        <Stack.Screen name="maintenance" />
        {/* Public payment surfaces: web serves /pay and /request links to
            guests (checkout collects a guest email), so the deep links must
            open outside the authenticated stack too. */}
        <Stack.Screen name="pay/[token]" />
        <Stack.Screen name="request/[token]" />
        <Stack.Screen name="pay/scan" />
        <Stack.Protected guard={!isAuthenticated}>
          <Stack.Screen name="auth" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={isAuthenticated}>
          <Stack.Screen name="dashboard" options={{ title: t("dashboard") }} />
          <Stack.Screen name="settings" options={{ title: t("settings") }} />
          <Stack.Screen name="settings/workspace" options={{ title: t("workspace") }} />
          <Stack.Screen name="workspace" options={{ title: t("workspace") }} />
          <Stack.Screen name="admin" options={{ title: t("admin") }} />

          <Stack.Screen name="agent" options={{ title: t("agent") }} />
          <Stack.Screen name="notifications" options={{ title: t("notifications") }} />
          <Stack.Screen name="contacts" options={{ title: shellT("routes.contacts") }} />
        </Stack.Protected>
      </Stack>
      <PrimaryTabBar />
    </View>
  );
}

function ShellStatusBar() {
  const { theme } = useUniwind();
  return <StatusBar style={statusBarStyleFor(theme === "dark" ? "dark" : "light")} />;
}

export function ExpoRootLayout() {
  const app = <AppNavigation />;
  const analyticsApp = app;
  const instrumentedApp = <PlatformI18nProvider>{analyticsApp}</PlatformI18nProvider>;

  return (
    <>
      {instrumentedApp}
      <ShellStatusBar />
    </>
  );
}
