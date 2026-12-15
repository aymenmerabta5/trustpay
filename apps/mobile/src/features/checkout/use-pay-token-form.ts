"use client";

import { useForm, useStore } from "@tanstack/react-form";
import { isValidGuestEmail } from "./models";

/**
 * Form state for the pay screen: owns the amount and guest email values and
 * derives email validity. Payment submission and sequencing remain in the pay
 * workflow hook.
 */
export function usePayTokenForm() {
  const form = useForm({
    defaultValues: { amount: "", guestEmail: "" },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);
  const emailValid = isValidGuestEmail(values.guestEmail);
  return { form, values, emailValid };
}
