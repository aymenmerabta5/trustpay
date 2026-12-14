"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { SecurityCenterWorkspace } from "../use-security-center";

export function SecurityView({
  loading,
  twoFactorEnabled,
  sessions,
  activeCount,
  error,
  retry,
}: SecurityCenterWorkspace): React.JSX.Element {
  const t = useTranslations("profiles");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("securityTitle")}</CardTitle>
        <CardDescription className="max-w-[65ch]">{t("securityDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              {error}
              <Button type="button" size="sm" variant="outline" onClick={retry}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {loading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={twoFactorEnabled ? "default" : "secondary"}>
                {twoFactorEnabled ? t("twoFactorEnabled") : t("twoFactorDisabled")}
              </Badge>
              <span className="text-sm text-muted-foreground">
                {t("sessionsActive", { count: activeCount })}
              </span>
            </div>
            {sessions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noSessions")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {sessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 truncate" dir="auto">
                      {session.userAgent ?? session.ipAddress ?? session.id}
                    </span>
                    {session.ipAddress ? (
                      <span className="text-muted-foreground" dir="ltr">
                        {session.ipAddress}
                      </span>
                    ) : null}
                    {session.isCurrent ? <Badge>{t("currentDevice")}</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
