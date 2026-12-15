import type * as React from "react";
import type { TextInputProps } from "react-native";
import { NativeFormField } from "@/components/form-fields/native-field";
import type { FraudScorerModel } from "../use-fraud-scorer";

/** Text/number fields the QR detector accepts; chips handle channel and OS. */
export type ScorerInputName =
  | "amountDzd"
  | "merchantWilaya"
  | "payerHomeWilaya"
  | "ipWilaya"
  | "deviceAgeDays"
  | "failedPins1h"
  | "payerTxnCount1h"
  | "deviceTxnCount1h"
  | "merchantTxnCount1h"
  | "qrPayload";

/** One bound scorer input: label plus form state, errors and blur wiring. */
export function ScorerInput({
  form,
  name,
  label,
  keyboardType,
}: {
  form: FraudScorerModel["form"];
  name: ScorerInputName;
  label: string;
  keyboardType?: TextInputProps["keyboardType"];
}): React.JSX.Element {
  return (
    <form.Field name={name}>
      {(field) => (
        <NativeFormField
          label={label}
          value={field.state.value ?? ""}
          onChange={field.handleChange}
          onBlur={field.handleBlur}
          errors={field.state.meta.errors}
          keyboardType={keyboardType}
        />
      )}
    </form.Field>
  );
}
