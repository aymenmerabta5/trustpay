"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";

/** Loading / empty / error triple every Mission Control tab must define. */

export interface ErrorPanelProps {
  title: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorPanel({
  title,
  message,
  retryLabel,
  onRetry,
}: ErrorPanelProps): React.JSX.Element {
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      {onRetry && retryLabel ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </Alert>
  );
}

export interface EmptyPanelProps {
  title: string;
  description?: string;
  children?: React.ReactNode;
}

export function EmptyPanel({ title, description, children }: EmptyPanelProps): React.JSX.Element {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {children}
    </Empty>
  );
}

export function LoadingPanel({ label }: { label: string }): React.JSX.Element {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Spinner aria-hidden />
      <span>{label}</span>
    </div>
  );
}
