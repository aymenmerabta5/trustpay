import type * as React from "react";
import { Pressable, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

export function SectionHeading({
  title,
  description,
  badge,
}: {
  title: string;
  description?: string;
  badge?: string;
}): React.JSX.Element {
  return (
    <View className="gap-2">
      {badge ? (
        <Badge variant="secondary" className="self-start">
          {badge}
        </Badge>
      ) : null}
      <Text accessibilityRole="header" className="text-2xl font-bold tracking-tight">
        {title}
      </Text>
      {description ? <Text className="text-sm text-muted-foreground">{description}</Text> : null}
    </View>
  );
}

export function FormField({
  label,
  description,
  error,
  children,
}: {
  label: string;
  description?: string;
  error?: string | null;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <View className="gap-1.5">
      <Label>{label}</Label>
      {description ? <Text className="text-xs text-muted-foreground">{description}</Text> : null}
      {children}
      {error ? (
        <Text accessibilityRole="alert" className="text-xs text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

interface Option<Value extends string> {
  value: Value;
  label: string;
}

export function OptionChips<Value extends string>({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: readonly Option<Value>[];
  value: Value;
  disabled?: boolean;
  onChange: (value: Value) => void;
}): React.JSX.Element {
  return (
    <View className="gap-1.5">
      <Label>{label}</Label>
      <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected, disabled: Boolean(disabled) }}
              disabled={disabled}
              onPress={() => onChange(option.value)}
              className={cn(
                "min-h-11 items-center justify-center rounded-md border px-3 py-2",
                selected ? "border-primary bg-primary" : "border-input bg-background",
                disabled && "opacity-50",
              )}
            >
              <Text
                className={cn(
                  "text-sm font-medium",
                  selected ? "text-primary-foreground" : "text-foreground",
                )}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}): React.JSX.Element {
  return (
    <View className="items-center gap-2 rounded-lg border border-dashed border-border px-4 py-8">
      <Text className="text-center font-semibold">{title}</Text>
      {description ? (
        <Text className="text-center text-sm text-muted-foreground">{description}</Text>
      ) : null}
      {action ? <View className="pt-2">{action}</View> : null}
    </View>
  );
}

export function LoadingBlock({ label }: { label: string }): React.JSX.Element {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} className="gap-2 py-2">
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </View>
  );
}

export function LoadError({
  title,
  message,
  retryLabel,
  onRetry,
  pending,
}: {
  title: string;
  message: string;
  retryLabel: string;
  onRetry: () => void;
  pending?: boolean;
}): React.JSX.Element {
  return (
    <Alert accessibilityRole="alert" variant="destructive" className="gap-2">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: Boolean(pending), busy: Boolean(pending) }}
        disabled={pending}
        onPress={onRetry}
        className={cn(
          "min-h-11 items-center justify-center self-start rounded-md border border-destructive/50 px-3",
          pending && "opacity-50",
        )}
      >
        <Text className="text-sm font-medium text-destructive">{retryLabel}</Text>
      </Pressable>
    </Alert>
  );
}

export function InlineError({
  message,
  onDismiss,
  dismissLabel,
}: {
  message: string;
  onDismiss?: () => void;
  dismissLabel?: string;
}): React.JSX.Element {
  return (
    <Alert accessibilityRole="alert" variant="destructive" className="gap-2">
      <AlertDescription>{message}</AlertDescription>
      {onDismiss && dismissLabel ? (
        <Pressable
          accessibilityRole="button"
          onPress={onDismiss}
          className="min-h-11 items-center justify-center self-start rounded-md border border-destructive/50 px-3"
        >
          <Text className="text-sm font-medium text-destructive">{dismissLabel}</Text>
        </Pressable>
      ) : null}
    </Alert>
  );
}
