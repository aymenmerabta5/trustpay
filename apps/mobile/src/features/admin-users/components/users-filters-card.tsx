import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { ADMIN_SEARCH_MAX_LENGTH } from "../model";
import type { useAdminFilters } from "../use-admin-forms";

export function UsersFiltersCard({
  filters,
  searching,
}: {
  filters: ReturnType<typeof useAdminFilters>;
  searching: boolean;
}): React.JSX.Element {
  const t = useTranslations("adminUsers");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("filters.label")}</CardTitle>
        <Text className="text-sm text-muted-foreground">{t("filters.description")}</Text>
      </CardHeader>
      <CardContent className="gap-3">
        <filters.form.Field
          name="search"
          validators={{
            onChange: ({ value }) =>
              value.trim().length > ADMIN_SEARCH_MAX_LENGTH
                ? t("validation.searchTooLong")
                : undefined,
          }}
        >
          {(field) => (
            <View className="gap-1.5">
              <Input
                value={field.state.value}
                onChangeText={field.handleChange}
                onBlur={field.handleBlur}
                placeholder={t("filters.placeholder")}
                accessibilityLabel={t("filters.label")}
                autoCapitalize="none"
                autoComplete="off"
                returnKeyType="search"
                onSubmitEditing={filters.apply}
              />
              {field.state.meta.errors.length > 0 ? (
                <Text accessibilityRole="alert" className="text-xs text-destructive">
                  {t("validation.searchTooLong")}
                </Text>
              ) : null}
            </View>
          )}
        </filters.form.Field>
        <View className="flex-row flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onPress={filters.apply}>
            {t("filters.search")}
          </Button>
          {filters.search ? (
            <Button size="sm" variant="ghost" onPress={filters.clear}>
              {t("filters.clear")}
            </Button>
          ) : null}
          <Text accessibilityLiveRegion="polite" className="text-xs text-muted-foreground">
            {searching ? t("filters.updating") : ""}
          </Text>
        </View>
      </CardContent>
    </Card>
  );
}
