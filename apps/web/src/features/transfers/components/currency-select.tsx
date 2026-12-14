"use client";

import type * as React from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { SUPPORTED_CURRENCIES } from "../models";

export function CurrencySelect({
  id,
  label,
  value,
  includeSame,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  includeSame?: boolean;
  onChange(value: string): void;
}): React.JSX.Element {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="flex h-10 w-full items-center rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {includeSame ? <option value="same">—</option> : null}
        {SUPPORTED_CURRENCIES.map((currency) => (
          <option key={currency} value={currency}>
            {currency}
          </option>
        ))}
      </select>
    </Field>
  );
}
