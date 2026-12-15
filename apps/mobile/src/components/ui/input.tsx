import * as React from "react";
import { TextInput, type TextInputProps } from "react-native";
import { useCSSVariable } from "uniwind";
import { cn } from "@/lib/utils";

export interface InputProps extends TextInputProps {
  className?: string;
}

export const Input = React.forwardRef<TextInput, InputProps>(
  ({ className, placeholderTextColor, ...props }, ref) => {
    // `placeholder:` is a no-op on native TextInput; resolve the semantic token
    // explicitly so placeholders follow the active light/dark theme.
    const mutedForeground = useCSSVariable("--muted-foreground");
    const resolvedPlaceholder =
      placeholderTextColor ?? (typeof mutedForeground === "string" ? mutedForeground : undefined);
    return (
      <TextInput
        ref={ref}
        placeholderTextColor={resolvedPlaceholder}
        className={cn(
          "flex h-11 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground",
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";
