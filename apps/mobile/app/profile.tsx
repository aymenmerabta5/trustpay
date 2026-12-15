import type * as React from "react";
import { Stack } from "expo-router";
import { ProfilesProfilePage } from "@/features/profiles/page";
import { useSurfaceTranslations } from "@/lib/translations";

export default function ProfileRoute(): React.JSX.Element {
  const t = useSurfaceTranslations("settings");
  return (
    <>
      <Stack.Screen options={{ title: t("profileTitle") }} />
      <ProfilesProfilePage />
    </>
  );
}
