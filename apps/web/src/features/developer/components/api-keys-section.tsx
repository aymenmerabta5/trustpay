"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { useDeveloperWorkspace } from "../use-developer-workspace";

export function ApiKeysSection(
  workspace: ReturnType<typeof useDeveloperWorkspace>,
): React.JSX.Element {
  const t = useTranslations("developer");
  const { pending, apiKeys } = workspace;
  const {
    items: keys,
    name: keyName,
    setName: setKeyName,
    scopes: keyScopes,
    setScopes: setKeyScopes,
    submit: submitKey,
    revoke: revokeKey,
    rotate: rotateKey,
  } = apiKeys;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("apiKeysTitle")}</CardTitle>
        <CardDescription>{t("apiKeysDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="developer-key-name">{t("keyName")}</Label>
          <Input
            id="developer-key-name"
            value={keyName}
            onChange={(event) => setKeyName(event.target.value)}
            disabled={pending}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="developer-key-scopes">{t("keyScopes")}</Label>
          <Input
            id="developer-key-scopes"
            value={keyScopes}
            onChange={(event) => setKeyScopes(event.target.value)}
            disabled={pending}
          />
        </div>
        <Button type="button" onClick={submitKey} disabled={pending || keyName.trim() === ""}>
          {t("createKey")}
        </Button>
        <ul className="flex flex-col gap-3">
          {keys.map((key) => (
            <li
              key={key.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
            >
              <span className="text-sm">
                <span className="font-medium">{key.name}</span>{" "}
                <span className="font-mono text-muted-foreground">{key.keyPrefix}…</span>{" "}
                <span className="text-muted-foreground">
                  {key.status} · {key.scopes.join(", ")}
                </span>
              </span>
              <span className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending || key.status !== "active"}
                  onClick={() => rotateKey(key.id)}
                >
                  {t("rotateKey")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending || key.status !== "active"}
                  onClick={() => revokeKey(key.id)}
                >
                  {t("revokeKey")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
