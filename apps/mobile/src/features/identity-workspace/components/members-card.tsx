import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { compactIdentityId } from "../access";
import type { WorkspaceMembers } from "../use-workspace-members";
import { useTranslations } from "@/lib/i18n";

export function MembersCard({
  model,
  loading,
}: {
  model: WorkspaceMembers;
  loading: boolean;
}): React.JSX.Element {
  const t = useTranslations("workspace");
  const roleLabel = (role: string) =>
    role === "owner" ? t("roles.owner") : role === "admin" ? t("roles.admin") : t("roles.member");
  return (
    <Card>
      <CardHeader>
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 gap-1">
            <CardTitle>{t("members")}</CardTitle>
            <CardDescription>{t("membersPolicyDescription")}</CardDescription>
          </View>
          <Badge variant="secondary">{String(model.members.length)}</Badge>
        </View>
      </CardHeader>
      <CardContent className="gap-3">
        {loading ? <ActivityIndicator accessibilityLabel={t("members")} /> : null}
        {model.members.map((member) => {
          const isCurrentUser = member.userId === model.currentUser?.id;
          const currentName = isCurrentUser ? model.currentUser?.name?.trim() : undefined;
          return (
            <View key={member.id} className="gap-2 rounded-xl border border-border p-3">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="font-medium">
                  {currentName || (isCurrentUser ? t("you") : t("memberLabel"))}
                </Text>
                {currentName ? (
                  <Text className="text-xs text-muted-foreground">{t("you")}</Text>
                ) : null}
                <Badge variant="secondary">{roleLabel(member.role)}</Badge>
              </View>
              <Text className="text-xs text-muted-foreground" accessibilityLabel={member.userId}>
                {compactIdentityId(member.userId)}
              </Text>
              {model.access.canManageMember(member) ? (
                <View className="flex-row flex-wrap gap-2">
                  {model.access.rolesForMember(member).map((role) => (
                    <Button
                      key={role}
                      size="sm"
                      variant={role === member.role ? "default" : "outline"}
                      disabled={model.pending || role === member.role}
                      onPress={() => model.changeRole(member, role)}
                    >
                      <Text>{roleLabel(role)}</Text>
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={model.pending}
                    onPress={() => model.remove(member)}
                  >
                    <Text>{t("remove")}</Text>
                  </Button>
                </View>
              ) : null}
            </View>
          );
        })}
      </CardContent>
    </Card>
  );
}
