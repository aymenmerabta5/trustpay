"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HISTORY_KINDS, SIMULATED_CURRENCIES } from "../model";
import type { TransactionsModel } from "../use-transactions";

export function TransactionsFilters(model: TransactionsModel): React.JSX.Element {
  const t = useTranslations("wallet");
  const kindOptions = [
    { value: "all", label: t("transactions.allKinds") },
    ...HISTORY_KINDS.map((kind) => ({ value: kind, label: t(`kinds.${kind}` as never) })),
  ];
  const currencyOptions = [
    { value: "all", label: t("transactions.allCurrencies") },
    ...SIMULATED_CURRENCIES.map((currency) => ({ value: currency, label: currency })),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("transactions.filters")}</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field>
            <FieldLabel htmlFor="tx-kind">{t("transactions.kindLabel")}</FieldLabel>
            <Select
              items={kindOptions}
              value={model.kind || "all"}
              onValueChange={(value) => model.setKind(value === "all" ? "" : (value ?? ""))}
            >
              <SelectTrigger id="tx-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {kindOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="tx-currency">{t("transactions.currencyLabel")}</FieldLabel>
            <Select
              items={currencyOptions}
              value={model.currency || "all"}
              onValueChange={(value) => model.setCurrency(value === "all" ? "" : (value ?? ""))}
            >
              <SelectTrigger id="tx-currency" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {currencyOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="tx-from">{t("transactions.fromLabel")}</FieldLabel>
            <Input
              id="tx-from"
              type="date"
              value={model.from}
              onChange={(event) => model.setFrom(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="tx-to">{t("transactions.toLabel")}</FieldLabel>
            <Input
              id="tx-to"
              type="date"
              value={model.to}
              onChange={(event) => model.setTo(event.target.value)}
            />
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
