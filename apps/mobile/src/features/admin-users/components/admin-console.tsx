import type * as React from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from "react-native";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { AdminDisputesWorkspace } from "@/features/admin-disputes/admin-disputes-workspace";
import { AttackLabWorkspace } from "@/features/admin-lab/attack-lab-workspace";
import { AuditWorkspace } from "@/features/admin-metrics/audit-workspace";
import { MetricsWorkspace } from "@/features/admin-metrics/metrics-workspace";
import { AnalystWorkspace } from "@/features/admin-risk/analyst-workspace";
import { FraudWorkspace } from "@/features/admin-risk/fraud-workspace";
import { RulesWorkspace } from "@/features/admin-risk/rules-workspace";
import { isAdminSection, type AdminSection } from "../admin-sections";
import { UsersWorkspace } from "../users-workspace";

/** The admin tab console: header, segmented sections and the shared refresh. */
export function AdminConsole({
  section,
  onSectionChange,
  refreshing,
  refresh,
}: {
  section: AdminSection;
  onSectionChange: (section: AdminSection) => void;
  refreshing: boolean;
  refresh: () => Promise<void>;
}): React.JSX.Element {
  const t = useTranslations("adminUsers");
  const common = useTranslations("common");
  const header = useTranslations("header");
  const trustpay = useTranslations("trustpay");

  return (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            accessibilityLabel={common("retry")}
          />
        }
      >
        <View className="w-full max-w-[960px] self-center gap-5 p-5 pb-10">
          <View className="gap-1">
            <Text className="text-xs font-semibold uppercase tracking-widest text-primary">
              {t("native.kicker")}
            </Text>
            <Text accessibilityRole="header" className="text-3xl font-bold tracking-tight">
              {header("admin")}
            </Text>
            <Text className="text-sm text-muted-foreground">{trustpay("nav.adminSection")}</Text>
          </View>

          <Tabs
            value={section}
            onValueChange={(value) => {
              if (isAdminSection(value)) onSectionChange(value);
            }}
          >
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <TabsList className="bg-muted">
                <TabsTrigger value="users">{header("users")}</TabsTrigger>
                <TabsTrigger value="fraud">{trustpay("nav.fraud")}</TabsTrigger>
                <TabsTrigger value="analyst">{t("native.analystTab")}</TabsTrigger>
                <TabsTrigger value="rules">{trustpay("nav.riskRules")}</TabsTrigger>
                <TabsTrigger value="disputes">{trustpay("nav.adminDisputes")}</TabsTrigger>
                <TabsTrigger value="lab">{trustpay("nav.lab")}</TabsTrigger>
                <TabsTrigger value="metrics">{trustpay("nav.metrics")}</TabsTrigger>
                <TabsTrigger value="audit">{trustpay("nav.audit")}</TabsTrigger>
              </TabsList>
            </ScrollView>
            <TabsContent value="users">
              <UsersWorkspace isAdmin />
            </TabsContent>
            <TabsContent value="fraud">
              <FraudWorkspace />
            </TabsContent>
            <TabsContent value="analyst">
              <AnalystWorkspace />
            </TabsContent>
            <TabsContent value="rules">
              <RulesWorkspace />
            </TabsContent>
            <TabsContent value="disputes">
              <AdminDisputesWorkspace />
            </TabsContent>
            <TabsContent value="lab">
              <AttackLabWorkspace />
            </TabsContent>
            <TabsContent value="metrics">
              <MetricsWorkspace onOpenSection={onSectionChange} />
            </TabsContent>
            <TabsContent value="audit">
              <AuditWorkspace />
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
