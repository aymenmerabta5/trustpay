import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { compactIdentityId } from "../access";
import type { WorkspaceTeams } from "../use-workspace-teams";

export function TeamMembersSection({ model }: { model: WorkspaceTeams }): React.JSX.Element {
  const t = useTranslations("workspace");
  const { memberForm } = model;
  return (
    <View className="gap-3 border-t border-border pt-4">
      {model.access.canWriteTeams && model.teamId ? (
        !model.membersReady ? (
          <ActivityIndicator accessibilityLabel={t("selectMember")} />
        ) : model.access.availableTeamMembers.length > 0 ? (
          <>
            <memberForm.Field name="userId">
              {(field) => (
                <View className="gap-2">
                  <Text>{t("selectMember")}</Text>
                  {model.access.availableTeamMembers.map((member) => (
                    <Button
                      key={member.userId}
                      variant={field.state.value === member.userId ? "default" : "outline"}
                      accessibilityState={{ selected: field.state.value === member.userId }}
                      disabled={model.pending}
                      onPress={() => field.handleChange(member.userId)}
                    >
                      <Text>
                        {member.userId === model.currentUser?.id
                          ? model.currentUser?.name?.trim() || t("you")
                          : t("memberLabel") + " " + compactIdentityId(member.userId)}
                      </Text>
                    </Button>
                  ))}
                  {field.state.meta.errors.length > 0 ? (
                    <Text accessibilityRole="alert" className="text-sm text-destructive">
                      {t("operationError")}
                    </Text>
                  ) : null}
                </View>
              )}
            </memberForm.Field>
            <memberForm.Subscribe selector={(state) => state.values.userId}>
              {(userId) => (
                <Button
                  disabled={model.pending || !userId}
                  onPress={() => void memberForm.handleSubmit()}
                >
                  <Text>{t("addMember")}</Text>
                </Button>
              )}
            </memberForm.Subscribe>
          </>
        ) : (
          <Text className="text-sm text-muted-foreground">{t("noEligibleMembers")}</Text>
        )
      ) : null}
      {model.teamMembers.map((member) => {
        const isCurrentUser = member.userId === model.currentUser?.id;
        const currentName = isCurrentUser ? model.currentUser?.name?.trim() : undefined;
        return (
          <View
            key={member.userId}
            className="flex-row items-center justify-between gap-3 rounded-xl border border-border p-3"
          >
            <View className="min-w-0 flex-1 gap-1">
              <Text className="font-medium">
                {currentName || (isCurrentUser ? t("you") : t("memberLabel"))}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {compactIdentityId(member.userId)}
              </Text>
            </View>
            {model.access.canWriteTeams ? (
              <Button
                size="sm"
                variant="outline"
                disabled={model.pending || !model.membersReady}
                onPress={() => model.removeMember(member.userId)}
              >
                <Text>{t("remove")}</Text>
              </Button>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
