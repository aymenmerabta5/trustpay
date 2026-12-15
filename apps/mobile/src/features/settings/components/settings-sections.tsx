import type * as React from "react";
import { View } from "react-native";
import { Link, type Href } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { SettingsUser } from "../model";
import type { ProfileForm } from "../use-profile-form";
import type { PasswordForm } from "../use-password-form";
import type { TwoFactorSettings } from "../use-two-factor-settings";
import type { IdentitySessions } from "../use-identity-sessions";
import { ProfileView } from "./profile-view";
import { PasswordView } from "./password-view";
import { TwoFactorView } from "./two-factor-view";
import { SessionsView } from "./sessions-view";

// Typed routes regenerate on the next `expo start`; the route files exist.
const DEVELOPER_HREF = "/settings/developer" as Href;
const STATEMENTS_HREF = "/settings/statements" as Href;

export interface SettingsSectionsProps {
  user: SettingsUser;
  profile: ProfileForm;
  password: PasswordForm;
  twoFactor: TwoFactorSettings;
  sessions: IdentitySessions;
  contactsLabel: string;
  developerLabel: string;
  statementsLabel: string;
  forgotPasswordLabel: string;
}

export function SettingsSections({
  user,
  profile,
  password,
  twoFactor,
  sessions,
  contactsLabel,
  developerLabel,
  statementsLabel,
  forgotPasswordLabel,
}: SettingsSectionsProps): React.JSX.Element {
  return (
    <View className="gap-5">
      <ProfileView model={profile} email={user.email} role={user.role ?? "user"} />
      <PasswordView model={password} />
      <TwoFactorView model={twoFactor} />
      <View className="flex-row gap-2">
        <Link href="/auth/forgot-password" asChild>
          <Button variant="outline">
            <Text>{forgotPasswordLabel}</Text>
          </Button>
        </Link>
      </View>
      <SessionsView model={sessions} />
      <MoreSection
        contactsLabel={contactsLabel}
        developerLabel={developerLabel}
        statementsLabel={statementsLabel}
      />
    </View>
  );
}

function MoreSection({
  contactsLabel,
  developerLabel,
  statementsLabel,
}: {
  contactsLabel: string;
  developerLabel: string;
  statementsLabel: string;
}): React.JSX.Element {
  return (
    <View className="flex-row flex-wrap gap-2">
      <Link href="/contacts" asChild>
        <Button variant="outline">
          <Text>{contactsLabel}</Text>
        </Button>
      </Link>
      <Link href={DEVELOPER_HREF} asChild>
        <Button variant="outline">
          <Text>{developerLabel}</Text>
        </Button>
      </Link>
      <Link href={STATEMENTS_HREF} asChild>
        <Button variant="outline">
          <Text>{statementsLabel}</Text>
        </Button>
      </Link>
    </View>
  );
}
