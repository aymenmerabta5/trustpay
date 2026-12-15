import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { EmptyState, FormField, LoadingBlock } from "@/features/admin-users/components/admin-ui";
import { OptionChips } from "@/features/admin-users/components/option-chips";
import { blacklistEntryKey, blacklistKindKey } from "../model";
import type { BlacklistModel } from "../use-blacklist";
import type { BlacklistKind } from "../types";

const KINDS: readonly BlacklistKind[] = ["user", "email", "device", "ip"];

export function BlacklistPanel({ model }: { model: BlacklistModel }): React.JSX.Element {
  const { t } = model;
  const kindOptions = KINDS.map((kind) => ({ value: kind, label: t(blacklistKindKey(kind)) }));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("rules.blacklist.title")}</CardTitle>
        <CardDescription>{t("rules.blacklist.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        {model.loadErrorText || model.errorText ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("rules.blacklist.errorTitle")}</AlertTitle>
            <AlertDescription>{model.errorText ?? model.loadErrorText}</AlertDescription>
          </Alert>
        ) : null}
        {model.isLoading ? <LoadingBlock label={t("common.loading")} /> : null}
        {!model.isLoading && model.items.length === 0 ? (
          <EmptyState title={t("rules.blacklist.empty")} />
        ) : null}
        {model.items.map((entry) => {
          const key = blacklistEntryKey(entry);
          return (
            <View
              key={key}
              className="flex-row flex-wrap items-center gap-2 rounded-lg border border-border p-3"
            >
              <Badge variant="outline">{t(blacklistKindKey(entry.kind))}</Badge>
              <Text selectable className="flex-1 text-sm">
                {entry.value}
              </Text>
              <Button
                size="sm"
                variant="outline"
                disabled={model.pending}
                isLoading={model.removingKey === key}
                onPress={() => model.remove(entry)}
              >
                {t("rules.blacklist.remove")}
              </Button>
            </View>
          );
        })}
        <OptionChips
          label={t("rules.blacklist.kindLabel")}
          options={kindOptions}
          value={model.kind}
          disabled={model.pending}
          onChange={model.setKind}
        />
        <FormField label={t("rules.blacklist.valueLabel")} error={model.valueError}>
          <Input
            value={model.value}
            onChangeText={model.setValue}
            placeholder={t("rules.blacklist.valuePlaceholder")}
            autoCapitalize="none"
            maxLength={320}
            editable={!model.pending}
          />
        </FormField>
        <Button
          className="self-start"
          disabled={model.pending}
          isLoading={model.pending && model.removingKey === null}
          onPress={() => void model.add()}
        >
          {t("rules.blacklist.add")}
        </Button>
      </CardContent>
    </Card>
  );
}
