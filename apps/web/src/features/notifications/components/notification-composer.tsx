"use client";
import type * as React from "react";
import { useSurfaceTranslations } from "@/lib/translations";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface NotificationComposerProps {
  title: string;
  body: string;
  pending: boolean;
  onTitleChange(value: string): void;
  onBodyChange(value: string): void;
  onSubmit(): void;
}

export function NotificationComposer({
  title,
  body,
  pending,
  onTitleChange,
  onBodyChange,
  onSubmit,
}: NotificationComposerProps): React.JSX.Element {
  const t = useSurfaceTranslations("notifications");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("create")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="notification-title">{t("titleLabel")}</FieldLabel>
              <Input
                id="notification-title"
                value={title}
                onChange={(event) => onTitleChange(event.target.value)}
                maxLength={160}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="notification-body">{t("bodyLabel")}</FieldLabel>
              <Textarea
                id="notification-body"
                value={body}
                onChange={(event) => onBodyChange(event.target.value)}
                maxLength={2000}
              />
            </Field>
            <Button className="w-fit" type="submit" disabled={pending} aria-busy={pending}>
              {t("create")}
              {pending ? "…" : ""}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
