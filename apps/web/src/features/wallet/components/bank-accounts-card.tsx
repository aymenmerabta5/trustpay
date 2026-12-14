"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { BankAccount } from "../queries";

interface BankAccountsCardProps {
  accounts: BankAccount[];
  pending: boolean;
  onAdd(): void;
  onRemove(bankAccountId: string): void;
}

export function BankAccountsCard({
  accounts,
  pending,
  onAdd,
  onRemove,
}: BankAccountsCardProps): React.JSX.Element {
  const t = useTranslations("wallet");
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle as="h2">{t("bank.title")}</CardTitle>
          <CardDescription>{t("bank.description")}</CardDescription>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={onAdd}>
          {t("bank.add")}
        </Button>
      </CardHeader>
      <CardContent>
        {accounts.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("bank.empty")}</EmptyTitle>
              <EmptyDescription>{t("bank.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex flex-col gap-3">
            {accounts.map((account) => (
              <li
                key={account.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 last:border-0"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="truncate">{account.label}</span>
                    {account.isDefault ? (
                      <Badge variant="secondary">{t("bank.default")}</Badge>
                    ) : null}
                  </span>
                  <span className="text-sm text-muted-foreground" dir="ltr">
                    {account.accountNumberMasked} · {account.currency}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => onRemove(account.id)}
                >
                  {t("bank.remove")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
