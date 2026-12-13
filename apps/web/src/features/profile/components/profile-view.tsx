"use client";
import type * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSurfaceTranslations } from "@/lib/translations";
import { isAdminRole, profileInitials, type ProfileUser } from "../model";

export function ProfileView({ user }: { user: ProfileUser }): React.JSX.Element {
  const t = useSurfaceTranslations("settings");
  const nav = useSurfaceTranslations("header");
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-5 py-8 sm:px-8 lg:py-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("profileTitle")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("profileDescription")}
        </p>
      </div>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <span
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-muted font-semibold text-muted-foreground"
            >
              {profileInitials(user.name, user.email)}
            </span>
            <div className="min-w-0">
              <CardTitle as="h2" className="truncate">
                {user.name ?? t("profile.nameNotSet")}
              </CardTitle>
              <CardDescription className="truncate">{user.email}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t("profile.emailLabel")}
              </dt>
              <dd className="break-all text-sm">{user.email}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t("profile.roleLabel")}
              </dt>
              <dd className="text-sm">
                <Badge variant="secondary">{user.role ?? "user"}</Badge>
              </dd>
            </div>
          </dl>
          <Button
            className="w-auto self-start"
            render={<Link href="/settings" />}
            nativeButton={false}
          >
            {t("profile.submit")}
          </Button>
        </CardContent>
      </Card>
      <nav aria-label={nav("primaryNavigation")} className="flex flex-wrap gap-2">
        <Button variant="outline" render={<Link href="/dashboard" />} nativeButton={false}>
          {nav("dashboard")}
        </Button>
        <Button variant="outline" render={<Link href="/settings" />} nativeButton={false}>
          {nav("settings")}
        </Button>
        {isAdminRole(user.role) ? (
          <>
            <Button variant="outline" render={<Link href="/admin/users" />} nativeButton={false}>
              {nav("users")}
            </Button>
          </>
        ) : null}
      </nav>
    </main>
  );
}
