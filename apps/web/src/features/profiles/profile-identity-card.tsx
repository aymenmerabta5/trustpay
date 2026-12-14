"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileIdentityView } from "./components/profile-identity-view";
import { profileErrorKey } from "./model";
import { useMyProfileQuery, type UserProfile } from "./queries";
import { useProfileWorkspace } from "./use-profile-workspace";

export function TrustPayProfileIdentityCard(): React.JSX.Element {
  const t = useTranslations("profiles");
  const profileQuery = useMyProfileQuery();
  if (profileQuery.isPending) {
    return (
      <Card role="status" aria-busy={true} aria-label={t("loading")}>
        <CardHeader>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-9 w-36" />
        </CardContent>
      </Card>
    );
  }
  if (!profileQuery.data) {
    const errorKey = profileErrorKey(profileQuery.error);
    return (
      <Alert variant="destructive" role="alert">
        <AlertTitle>{t("errorTitle")}</AlertTitle>
        <AlertDescription>{errorKey ? t(errorKey) : t("genericError")}</AlertDescription>
      </Alert>
    );
  }
  return (
    <IdentityEditor
      key={profileQuery.data.userId}
      initialProfile={profileQuery.data}
    />
  );
}

function IdentityEditor({ initialProfile }: { initialProfile: UserProfile }): React.JSX.Element {
  const workspace = useProfileWorkspace(initialProfile);
  return <ProfileIdentityView {...workspace} />;
}
