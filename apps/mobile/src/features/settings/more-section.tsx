import type * as React from "react";
import { View } from "react-native";
import { Link, type Href } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { createProfilesTranslate } from "@/features/profiles/model";
import { useDeveloperT } from "@/features/developer/use-developer-translations";

// Typed routes regenerate on the next `expo start`; the route files exist.
const DEVELOPER_HREF = "/settings/developer" as Href;
const STATEMENTS_HREF = "/settings/statements" as Href;

/** Secondary navigation: contacts, developer tools and statements. */
export function MoreSection(): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const profilesT = createProfilesTranslate(locale);
  const developerT = useDeveloperT();
  return (
    <View className="flex-row flex-wrap gap-2">
      <Link href="/contacts" asChild>
        <Button variant="outline">
          <Text>{profilesT("contactsTitle")}</Text>
        </Button>
      </Link>
      <Link href={DEVELOPER_HREF} asChild>
        <Button variant="outline">
          <Text>{developerT("title")}</Text>
        </Button>
      </Link>
      <Link href={STATEMENTS_HREF} asChild>
        <Button variant="outline">
          <Text>{developerT("statements.title")}</Text>
        </Button>
      </Link>
    </View>
  );
}
