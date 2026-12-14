"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { DisputeDetailWorkspace } from "../use-dispute-detail";

export function DisputeContributionForms({
  ws,
}: {
  ws: DisputeDetailWorkspace;
}): React.JSX.Element {
  const t = useTranslations("disputes");
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle as="h2">{t("detail.evidenceTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              ws.flow.submitEvidence();
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="evidence-body">{t("detail.evidenceBodyLabel")}</FieldLabel>
                <Textarea
                  id="evidence-body"
                  value={ws.evidenceForm.body}
                  onChange={(event) => ws.evidenceForm.setBody(event.target.value)}
                  dir="auto"
                  required
                  maxLength={4000}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="evidence-url">{t("detail.evidenceUrlLabel")}</FieldLabel>
                <Input
                  id="evidence-url"
                  value={ws.evidenceForm.evidenceUrl}
                  onChange={(event) => ws.evidenceForm.setEvidenceUrl(event.target.value)}
                  dir="ltr"
                  placeholder="https://…"
                  maxLength={2048}
                />
              </Field>
              <Button type="submit" className="w-fit" disabled={ws.flow.pending}>
                {t("detail.evidenceSubmit")}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t("detail.messageTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              ws.flow.submitMessage();
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="message-body">{t("detail.messageLabel")}</FieldLabel>
                <Textarea
                  id="message-body"
                  value={ws.messageForm.body}
                  onChange={(event) => ws.messageForm.setBody(event.target.value)}
                  dir="auto"
                  required
                  maxLength={4000}
                />
              </Field>
              <Button type="submit" className="w-fit" disabled={ws.flow.pending}>
                {t("detail.messageSubmit")}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
