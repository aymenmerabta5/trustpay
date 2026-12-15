import type * as React from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { StatementsWorkspaceModel } from "../use-statements-workspace";

export function StatementExportCard({
  model,
}: {
  model: StatementsWorkspaceModel;
}): React.JSX.Element {
  const { t } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("statements.exportTitle")}</CardTitle>
        <CardDescription>{t("statements.exportDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <Text className="text-sm font-medium">{t("statements.currency")}</Text>
        <Input
          value={model.form.currency}
          onChangeText={(value) => model.form.setCurrency(value.toUpperCase())}
          placeholder={t("statements.currencyPlaceholder")}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={3}
          editable={!model.flow.pending}
          style={{ textAlign: "left" }}
          accessibilityLabel={t("statements.currency")}
        />
        <Text className="text-sm font-medium">{t("statements.from")}</Text>
        <Input
          value={model.form.from}
          onChangeText={model.form.setFrom}
          placeholder={t("statements.datePlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={10}
          editable={!model.flow.pending}
          style={{ textAlign: "left" }}
          accessibilityLabel={t("statements.from")}
        />
        <Text className="text-sm font-medium">{t("statements.to")}</Text>
        <Input
          value={model.form.to}
          onChangeText={model.form.setTo}
          placeholder={t("statements.datePlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={10}
          editable={!model.flow.pending}
          style={{ textAlign: "left" }}
          accessibilityLabel={t("statements.to")}
        />
        <Button
          disabled={model.flow.pending}
          isLoading={model.flow.pending}
          onPress={model.form.submit}
        >
          <Text>{model.flow.pending ? t("statements.exporting") : t("statements.export")}</Text>
        </Button>
      </CardContent>
    </Card>
  );
}
