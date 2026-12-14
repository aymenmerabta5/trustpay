import type * as React from "react";
import { Text, type TextProps } from "@/components/ui/text";

/**
 * Formatted amounts keep their currency order in RTL layouts: the Unicode
 * isolates pin the run to LTR and `writingDirection` covers iOS text.
 */
export function AmountText({ children, ...props }: TextProps): React.JSX.Element {
  return (
    <Text {...props} style={[{ writingDirection: "ltr" }, props.style]}>
      {"\u2066"}
      {children}
      {"\u2069"}
    </Text>
  );
}
