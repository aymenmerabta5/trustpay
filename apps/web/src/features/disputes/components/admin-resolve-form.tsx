"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AdminDisputesWorkspace } from "../use-admin-disputes";

const SELECT_CLASS =
  "flex h-10 w-full items-center rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function AdminResolveForm({ ws }: { ws: AdminDisputesWorkspace }): React.JSX.Element {
  const t = useTranslations("disputes");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("admin.resolveTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            ws.flow.resolveSelected();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="admin-resolution">{t("admin.resolutionLabel")}</FieldLabel>
              <select
                id="admin-resolution"
                value={ws.form.resolution}
                onChange={(event) => ws.form.setResolution(event.target.value)}
                className={SELECT_CLASS}
              >
                {ws.form.resolutionOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            {ws.form.resolution === "split" ? (
              <Field>
                <FieldLabel htmlFor="admin-buyer-amount">{t("admin.buyerAmountLabel")}</FieldLabel>
                <Input
                  id="admin-buyer-amount"
                  value={ws.form.buyerAmount}
                  onChange={(event) => ws.form.setBuyerAmount(event.target.value)}
                  inputMode="decimal"
                  dir="ltr"
                  required
                />
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="admin-resolution-note">{t("admin.noteLabel")}</FieldLabel>
              <Textarea
                id="admin-resolution-note"
                value={ws.form.resolutionNote}
                onChange={(event) => ws.form.setResolutionNote(event.target.value)}
                dir="auto"
                maxLength={4000}
              />
            </Field>
            <Button type="submit" className="w-fit" disabled={ws.flow.pending}>
              {ws.flow.pending ? t("admin.resolving") : t("admin.resolveSubmit")}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
