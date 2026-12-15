import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { canCreateAdminUser, type AdminRole } from "../model";
import type { useAdminCreateForm } from "../use-admin-forms";
import type { AdminOperations } from "../use-admin-operations";
import { FormField, InlineError } from "./admin-ui";
import { OptionChips } from "./option-chips";

function fieldError(errors: readonly unknown[]): string | null {
  for (const error of errors) if (typeof error === "string" && error) return error;
  return null;
}

export function AdminCreateCard({
  create,
  operations,
  onClose,
}: {
  create: ReturnType<typeof useAdminCreateForm>;
  operations: AdminOperations;
  onClose: () => void;
}): React.JSX.Element {
  const t = useTranslations("adminUsers");
  const { form, validateName, validateEmail, validatePassword } = create;
  const roleOptions: readonly { value: AdminRole; label: string }[] = [
    { value: "user", label: t("roles.user") },
    { value: "admin", label: t("roles.admin") },
  ];

  return (
    <Card>
      <CardHeader>
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <CardTitle>{t("create.cardTitle")}</CardTitle>
            <CardDescription>{t("create.cardDescription")}</CardDescription>
          </View>
          <Button variant="ghost" size="sm" onPress={onClose}>
            {t("create.back")}
          </Button>
        </View>
      </CardHeader>
      <CardContent className="gap-4">
        {operations.error ? (
          <InlineError
            message={operations.error}
            dismissLabel={t("list.dismiss")}
            onDismiss={operations.dismissError}
          />
        ) : null}
        <form.Field name="name" validators={{ onChange: ({ value }) => validateName(value) }}>
          {(field) => (
            <FormField
              label={t("create.nameLabel")}
              description={t("create.nameDescription")}
              error={fieldError(field.state.meta.errors)}
            >
              <Input
                value={field.state.value}
                onChangeText={field.handleChange}
                onBlur={field.handleBlur}
                placeholder={t("create.namePlaceholder")}
                autoComplete="name"
                maxLength={80}
                editable={!operations.createPending}
              />
            </FormField>
          )}
        </form.Field>
        <form.Field name="email" validators={{ onChange: ({ value }) => validateEmail(value) }}>
          {(field) => (
            <FormField
              label={t("create.emailLabel")}
              description={t("create.emailDescription")}
              error={fieldError(field.state.meta.errors)}
            >
              <Input
                value={field.state.value}
                onChangeText={field.handleChange}
                onBlur={field.handleBlur}
                placeholder={t("create.emailPlaceholder")}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                editable={!operations.createPending}
              />
            </FormField>
          )}
        </form.Field>
        <form.Field
          name="password"
          validators={{ onChange: ({ value }) => validatePassword(value) }}
        >
          {(field) => (
            <FormField
              label={t("create.passwordLabel")}
              description={t("create.passwordDescription")}
              error={fieldError(field.state.meta.errors)}
            >
              <Input
                value={field.state.value}
                onChangeText={field.handleChange}
                onBlur={field.handleBlur}
                secureTextEntry
                autoComplete="new-password"
                maxLength={128}
                editable={!operations.createPending}
              />
            </FormField>
          )}
        </form.Field>
        <form.Field name="role">
          {(field) => (
            <OptionChips
              label={t("create.roleLabel")}
              options={roleOptions}
              value={field.state.value as AdminRole}
              disabled={operations.createPending}
              onChange={(value) => field.handleChange(value)}
            />
          )}
        </form.Field>
        <Text className="text-xs text-muted-foreground">{t("create.roleDescription")}</Text>
        <form.Subscribe selector={(formState) => formState.values}>
          {(values) => (
            <Button
              className="self-start"
              disabled={operations.createPending || !canCreateAdminUser(values)}
              isLoading={operations.createPending}
              onPress={() => void form.handleSubmit()}
            >
              {operations.createPending ? t("create.creatingPending") : t("create.submit")}
            </Button>
          )}
        </form.Subscribe>
      </CardContent>
    </Card>
  );
}
