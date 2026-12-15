import type * as React from "react";
import { ActivityIndicator, ScrollView } from "react-native";
import { NativeFormField } from "@/components/form-fields/native-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { WorkspaceTeams } from "../use-workspace-teams";
import { useTranslations } from "@/lib/i18n";
import { TeamMembersSection } from "./team-members-section";

export function TeamsCard({
  model,
  loading,
}: {
  model: WorkspaceTeams;
  loading: boolean;
}): React.JSX.Element {
  const t = useTranslations("workspace");
  const { form } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("teams")}</CardTitle>
        <CardDescription>{t("teamsDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {loading ? <ActivityIndicator accessibilityLabel={t("teams")} /> : null}
        {model.teams.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2"
            accessibilityLabel={t("selectTeam")}
          >
            {model.teams.map((team) => (
              <Button
                key={team.id}
                size="sm"
                accessibilityState={{ selected: team.id === model.teamId }}
                variant={team.id === model.teamId ? "default" : "outline"}
                onPress={() => model.select(team.id)}
              >
                <Text>{team.name}</Text>
              </Button>
            ))}
          </ScrollView>
        ) : null}
        {model.access.canWriteTeams ? (
          <>
            <form.Field name="name">
              {(field) => (
                <NativeFormField
                  label={t("teamName")}
                  value={field.state.value}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                  errors={field.state.meta.errors}
                  disabled={model.pending}
                  placeholder={t("teamNamePlaceholder")}
                  maxLength={100}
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
            <Button disabled={model.pending} onPress={() => void form.handleSubmit()}>
              <Text>{t("create")}</Text>
            </Button>
          </>
        ) : null}
        {model.teamId ? (
          <Button
            variant="outline"
            disabled={model.pending || !model.access.canActivateTeam}
            onPress={model.activate}
          >
            <Text>{t("useSelectedTeam")}</Text>
          </Button>
        ) : null}
        {model.teamId &&
        model.currentUser &&
        model.membersReady &&
        !model.access.canActivateTeam ? (
          <Text className="text-sm text-muted-foreground">{t("teamMembershipRequired")}</Text>
        ) : null}
        <TeamMembersSection model={model} />
      </CardContent>
    </Card>
  );
}
