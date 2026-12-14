"use client";
import type * as React from "react";
import { ContactsView } from "./components/contacts-view";
import { useContactsWorkspace } from "./use-contacts-workspace";

export function TrustPayContactsCard(): React.JSX.Element {
  const workspace = useContactsWorkspace();
  return <ContactsView {...workspace} />;
}
