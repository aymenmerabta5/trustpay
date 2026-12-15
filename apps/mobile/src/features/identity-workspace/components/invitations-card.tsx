import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { NativeFormField } from "@/components/form-fields/native-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { WorkspaceInvitations } from "../use-workspace-invitations";
import { useTranslations } from "@/lib/i18n";

export function InvitationsCard({
  model,
  loading,
}: {
  model: WorkspaceInvitations;
  loading: boolean;
}): React.JSX.Element {
  const t = useTranslations("workspace");
  const { form } = model;
  const roles = ["admin", "member"] as const;
  const roleLabel = (role: string) =>
    role === "owner" ? t("roles.owner") : role === "admin" ? t("roles.admin") : t("roles.member");
  const statusLabel = (status: string) =>
    status === "pending"
      ? t("statuses.pending")
      : status === "accepted"
        ? t("statuses.accepted")
        : status === "expired"
          ? t("statuses.expired")
          : t("statuses.cancelled");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("invitations")}</CardTitle>
        <CardDescription>{t("invitationsDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {loading ? <ActivityIndicator accessibilityLabel={t("invitations")} /> : null}
        {model.canWrite ? (
          <>
            <form.Field name="email">
              {(field) => (
                <NativeFormField
                  label={t("inviteEmail")}
                  value={field.state.value}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                  errors={field.state.meta.errors}
                  disabled={model.pending}
                  placeholder={t("inviteEmailPlaceholder")}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  maxLength={255}
                />
              )}
            </form.Field>
            <form.Field name="role">
              {(field) => (
                <View className="gap-2">
                  <Text>{t("roleLabel")}</Text>
                  <View className="flex-row flex-wrap gap-2">
                    {roles.map((role) => (
                      <Button
                        key={role}
                        size="sm"
                        variant={role === field.state.value ? "default" : "outline"}
                        disabled={model.pending}
                        onPress={() => field.handleChange(role)}
                      >
                        <Text>{roleLabel(role)}</Text>
                      </Button>
                    ))}
                  </View>
                </View>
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
            <Button disabled={model.pending} onPress={() => void form.handleSubmit()}>
              <Text>{t("sendInvitation")}</Text>
            </Button>
          </>
        ) : null}
        {!model.permissions.isPending &&
        !model.permissions.hasError &&
        !model.permissions.canReadInvitations ? (
          <Text className="text-sm text-muted-foreground">{t("invitationsRestricted")}</Text>
        ) : null}
        {model.permissions.canReadInvitations
          ? model.invitations.map((invitation) => (
              <View key={invitation.id} className="gap-2 rounded-xl border border-border p-3">
                <Text className="font-medium">{invitation.email}</Text>
                <Text className="text-sm text-muted-foreground">
                  {roleLabel(invitation.role)} · {statusLabel(invitation.status)}
                </Text>
                {invitation.status === "pending" ? (
                  <View className="flex-row flex-wrap gap-2">
                    {model.canAccept(invitation) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={model.pending}
                        onPress={() => model.accept(invitation)}
                      >
                        <Text>{t("accept")}</Text>
                      </Button>
                    ) : null}
                    {model.canCancel ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={model.pending}
                        onPress={() => model.cancel(invitation)}
                      >
                        <Text>{t("cancel")}</Text>
                      </Button>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ))
          : null}
      </CardContent>
    </Card>
  );
}
