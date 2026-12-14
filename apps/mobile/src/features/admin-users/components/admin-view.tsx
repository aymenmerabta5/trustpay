import * as React from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { AdminDisputesSection } from "@/features/admin-disputes/components/admin-disputes-section";
import { AttackLabSection } from "@/features/admin-lab/components/attack-lab-section";
import { AuditSection } from "@/features/admin-metrics/components/audit-section";
import { MetricsSection } from "@/features/admin-metrics/components/metrics-section";
import { FraudSection } from "@/features/admin-risk/components/fraud-section";
import { RulesSection } from "@/features/admin-risk/components/rules-section";
import { useAdminRefresh, type useAdminIdentity } from "../queries";
import { AdminUsersSection } from "./users-section";

const ADMIN_SECTIONS = ["users", "fraud", "rules", "disputes", "lab", "metrics", "audit"] as const;
type AdminSection = (typeof ADMIN_SECTIONS)[number];

export function AdminView({
  identity,
}: {
  identity: ReturnType<typeof useAdminIdentity>;
}): React.JSX.Element {
  const t = useTranslations("adminUsers");
  const common = useTranslations("common");
  const header = useTranslations("header");
  const trustpay = useTranslations("trustpay");
  const [section, setSection] = React.useState<AdminSection>("users");
  const { refreshing, refresh } = useAdminRefresh();

  if (identity.sessionPending || (identity.hasSession && identity.applicationPending)) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel={common("loading")} />
      </View>
    );
  }

  if (!identity.isAdmin) {
    return (
      <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
        <Text accessibilityRole="header" className="text-2xl font-bold">
          {t("native.accessRequired")}
        </Text>
        <Text className="text-center text-sm text-muted-foreground">
          {t("native.accessDescription")}
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            accessibilityLabel={common("retry")}
          />
        }
      >
        <View className="w-full max-w-[960px] self-center gap-5 p-5">
          <View className="gap-1">
            <Text className="text-xs font-semibold uppercase tracking-widest text-primary">
              {t("native.kicker")}
            </Text>
            <Text accessibilityRole="header" className="text-3xl font-bold tracking-tight">
              {header("admin")}
            </Text>
            <Text className="text-sm text-muted-foreground">{trustpay("nav.adminSection")}</Text>
          </View>

          <Tabs value={section} onValueChange={(value) => setSection(value as AdminSection)}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <TabsList className="bg-muted">
                <TabsTrigger value="users">{header("users")}</TabsTrigger>
                <TabsTrigger value="fraud">{trustpay("nav.fraud")}</TabsTrigger>
                <TabsTrigger value="rules">{trustpay("nav.riskRules")}</TabsTrigger>
                <TabsTrigger value="disputes">{trustpay("nav.adminDisputes")}</TabsTrigger>
                <TabsTrigger value="lab">{trustpay("nav.lab")}</TabsTrigger>
                <TabsTrigger value="metrics">{trustpay("nav.metrics")}</TabsTrigger>
                <TabsTrigger value="audit">{trustpay("nav.audit")}</TabsTrigger>
              </TabsList>
            </ScrollView>
            <TabsContent value="users">
              <AdminUsersSection isAdmin={identity.isAdmin} />
            </TabsContent>
            <TabsContent value="fraud">
              <FraudSection />
            </TabsContent>
            <TabsContent value="rules">
              <RulesSection />
            </TabsContent>
            <TabsContent value="disputes">
              <AdminDisputesSection />
            </TabsContent>
            <TabsContent value="lab">
              <AttackLabSection />
            </TabsContent>
            <TabsContent value="metrics">
              <MetricsSection />
            </TabsContent>
            <TabsContent value="audit">
              <AuditSection />
            </TabsContent>
          </Tabs>
          <Text className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">
            {trustpay("disclaimer")}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
