import type * as React from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { NativeFormField } from "@/components/form-fields/native-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Text } from "@/components/ui/text";
import type { WorkspaceOrganizations } from "../use-workspace-organizations";
import { useTranslations } from "@/lib/i18n";

export function OrganizationsCard({ model }: { model: WorkspaceOrganizations }): React.JSX.Element {
  const t = useTranslations("workspace");
  const { form, organizations, organizationId, pending } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("organizations")}</CardTitle>
        <CardDescription>{t("mobileOrganizationsDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {model.loading ? (
          <ActivityIndicator accessibilityLabel={t("loadingOrganizations")} />
        ) : model.ready && organizations.length === 0 ? (
          <View className="gap-1">
            <Text className="font-medium">{t("noOrganizations")}</Text>
            <Text className="text-sm text-muted-foreground">{t("noOrganizationsDescription")}</Text>
          </View>
        ) : null}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
        >
          {organizations.map((organization) => (
            <Button
              key={organization.id}
              accessibilityState={{ selected: organization.id === organizationId }}
              variant={organization.id === organizationId ? "secondary" : "outline"}
              onPress={() => model.select(organization.id)}
              className="min-h-11 min-w-44 h-auto p-3"
            >
              <View className="items-start gap-1">
                <Text className="font-semibold" numberOfLines={1}>
                  {organization.name}
                </Text>
                <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                  {organization.slug}
                </Text>
              </View>
            </Button>
          ))}
        </ScrollView>
        <Separator />
        <form.Field name="name">
          {(field) => (
            <NativeFormField
              label={t("organizationName")}
              value={field.state.value}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
              errors={field.state.meta.errors}
              disabled={pending}
              maxLength={120}
            />
          )}
        </form.Field>
        <form.Field name="slug">
          {(field) => (
            <NativeFormField
              label={t("organizationSlug")}
              value={field.state.value}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
              errors={field.state.meta.errors}
              disabled={pending}
              placeholder={t("organizationSlugPlaceholder")}
              autoCapitalize="none"
              maxLength={80}
            />
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.errors.length}>
          {(errors) =>
            errors ? (
              <Text accessibilityRole="alert" className="text-destructive">
                {t("operationError")}
              </Text>
            ) : null
          }
        </form.Subscribe>
        <View className="flex-row flex-wrap gap-2">
          <Button disabled={pending} onPress={() => void form.handleSubmit()}>
            <Text>{t("createOrganization")}</Text>
          </Button>
          {organizationId ? (
            <Button disabled={pending} variant="outline" onPress={model.activate}>
              <Text>{t("useOrganization")}</Text>
            </Button>
          ) : null}
        </View>
      </CardContent>
    </Card>
  );
}
