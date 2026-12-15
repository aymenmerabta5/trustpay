"use client";
import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { usePlatformI18n } from "@/lib/i18n";
import { ContactsWorkspaceView } from "./components/contacts-workspace";
import { SignInRequired } from "./components/sign-in-required";
import { useProfileSessionState } from "./queries";
import { createProfilesTranslate } from "./model";
import { useContactsWorkspace } from "./use-contacts-workspace";

export function ProfilesContactsPage(): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const session = useProfileSessionState();
  const workspace = useContactsWorkspace();
  if (session.isPending) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator accessibilityLabel={createProfilesTranslate(locale)("loading")} />
      </View>
    );
  }
  if (!session.signedIn) return <SignInRequired />;
  return <ContactsWorkspaceView {...workspace} />;
}
