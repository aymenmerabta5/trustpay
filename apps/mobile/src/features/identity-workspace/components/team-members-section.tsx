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
                      disabled={model.pending}
                      onPress={() => field.handleChange(member.userId)}
                    >
                      <Text>
                        {member.userId === model.currentUser?.id
                          ? model.currentUser?.name || compactIdentityId(member.userId)
                          : compactIdentityId(member.userId)}
                      </Text>
                    </Button>
                  ))}
                </View>
              )}
            </memberForm.Field>
            <Button disabled={model.pending} onPress={() => void memberForm.handleSubmit()}>
              <Text>{t("addMember")}</Text>
            </Button>
          </>
        ) : (
          <Text className="text-sm text-muted-foreground">{t("noEligibleMembers")}</Text>
        )
      ) : null}
      {model.teamMembers.map((member) => (
        <View
          key={member.userId}
          className="flex-row items-center justify-between gap-3 rounded-xl border border-border p-3"
        >
          <Text>
            {member.userId === model.currentUser?.id
              ? model.currentUser?.name || compactIdentityId(member.userId)
              : compactIdentityId(member.userId)}
          </Text>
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
      ))}
    </View>
  );
}
