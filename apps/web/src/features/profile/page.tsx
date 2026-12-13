import type * as React from "react";
import { ProfileView } from "./components/profile-view";
import type { ProfileUser } from "./model";

export function ProfilePage({ user }: { user: ProfileUser }): React.JSX.Element {
  return <ProfileView user={user} />;
}
