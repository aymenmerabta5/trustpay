"use client";
import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { ContactsWorkspaceView } from "./components/contacts-workspace";
import { SignInRequired } from "./components/sign-in-required";
import { useProfileSessionState } from "./queries";
import { useContactsWorkspace } from "./use-contacts-workspace";

export function ProfilesContactsPage(): React.JSX.Element {
  const session = useProfileSessionState();
  const workspace = useContactsWorkspace();
  if (session.isPending) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator />
      </View>
    );
  }
  if (!session.signedIn) return <SignInRequired />;
  return <ContactsWorkspaceView {...workspace} />;
}
