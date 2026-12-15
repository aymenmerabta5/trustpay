import type * as React from "react";
import { ScrollView, View } from "react-native";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SectionHeading } from "@/features/admin-users/components/admin-ui";
import { FraudSection } from "./components/fraud-section";
import { MetricsSection } from "./metrics-section";
import { QueueSection } from "./queue-section";
import { ScorerSection } from "./scorer-section";
import { isFraudTab, useFraudConsole } from "./use-fraud-console";

/** Fraud console: risk alerts, QR scoring, analyst queue and model metrics. */
export function FraudWorkspace(): React.JSX.Element {
  const { t, tab, setTab, queue, lock, analytics } = useFraudConsole();
  return (
    <View className="gap-4">
      <SectionHeading
        badge={t("common.simulated")}
        title={t("fraud.title")}
        description={t("fraud.description")}
      />
      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (isFraudTab(value)) setTab(value);
        }}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-none">
          <TabsList className="bg-muted">
            <TabsTrigger value="alerts">{t("console.tabs.alerts")}</TabsTrigger>
            <TabsTrigger value="scorer">{t("console.tabs.scorer")}</TabsTrigger>
            <TabsTrigger value="queue">{t("console.tabs.queue")}</TabsTrigger>
            <TabsTrigger value="metrics">{t("console.tabs.metrics")}</TabsTrigger>
          </TabsList>
        </ScrollView>
        <TabsContent value="alerts">
          <FraudSection
            t={t}
            locale={queue.locale}
            queue={queue}
            lock={lock}
            analytics={analytics}
          />
        </TabsContent>
        <TabsContent value="scorer">
          <ScorerSection />
        </TabsContent>
        <TabsContent value="queue">
          <QueueSection />
        </TabsContent>
        <TabsContent value="metrics">
          <MetricsSection />
        </TabsContent>
      </Tabs>
    </View>
  );
}
