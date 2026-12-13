"use client";
import type * as React from "react";
import { NotificationComposer } from "./notification-composer";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { resolveNotificationDestination } from "@/lib/notifications";
import type { useNotificationWorkspace } from "../use-notification-workspace";
import { useSurfaceTranslations } from "@/lib/translations";

export function NotificationsWorkspace({
  title,
  setTitle,
  body,
  setBody,
  items,
  pending,
  loading,
  refreshing,
  loadError,
  displayedError,
  refresh,
  publish,
  open,
  markRead,
}: ReturnType<typeof useNotificationWorkspace>): React.JSX.Element {
  const t = useSurfaceTranslations("notifications");
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">{t("description")}</p>
      </header>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <NotificationComposer
          title={title}
          body={body}
          pending={pending}
          onTitleChange={setTitle}
          onBodyChange={setBody}
          onSubmit={publish}
        />
        <div className="flex min-w-0 flex-col gap-4">
          {displayedError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("unavailable")}</AlertTitle>
              <AlertDescription className="flex flex-col items-start gap-3">
                {displayedError}
                {loadError ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={refreshing || pending}
                    onClick={refresh}
                  >
                    {t("retry")}
                  </Button>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
          <section aria-label={t("title")} className="flex flex-col gap-2" aria-busy={refreshing}>
            {loading && items.length === 0 ? (
              <>
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </>
            ) : items.length === 0 ? (
              loadError ? null : (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>{t("empty")}</EmptyTitle>
                    <EmptyDescription>{t("description")}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )
            ) : (
              items.map((item) => (
                <Card key={item.id}>
                  <CardHeader className="p-4 sm:p-5">
                    <CardTitle as="h2" dir="auto" className="break-words text-base">
                      {item.title}
                    </CardTitle>
                    <CardDescription dir="auto" className="whitespace-pre-wrap break-words">
                      {item.body}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2 px-4 pb-4 sm:px-5 sm:pb-5">
                    {resolveNotificationDestination(item.href) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => open(item)}
                      >
                        {t("open")}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending || item.readAt !== null}
                      onClick={() => markRead(item.id)}
                    >
                      {item.readAt ? t("read") : t("markRead")}
                    </Button>
                  </CardContent>
                </Card>
              ))
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
