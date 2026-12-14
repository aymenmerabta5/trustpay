"use client";
import type * as React from "react";
import { ContactsWorkspaceView } from "./components/contacts-workspace";
import { useContactsWorkspace } from "./use-contacts-workspace";

export function ProfilesContactsPage(): React.JSX.Element {
  const workspace = useContactsWorkspace();
  return <ContactsWorkspaceView {...workspace} />;
}
