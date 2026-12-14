"use client";

import type * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/**
 * Shared chrome for the account-entry screens: one focused form column and a
 * product illustration beside it. The illustration moves below the form on
 * smaller screens instead of being removed.
 */
export function AuthFrame({
  backLabel,
  aside,
  children,
}: {
  backLabel: string;
  aside: React.ReactNode;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <main className="min-h-[calc(100svh-4rem)] bg-background">
      <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-10 sm:px-8 sm:py-14 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-center lg:gap-10 lg:py-16 xl:gap-16">
        <div className="mx-auto flex w-full max-w-[27rem] flex-col lg:mx-0">
          <Link
            href="/"
            className="inline-flex w-fit items-center gap-2 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
            {backLabel}
          </Link>
          <div className="mt-8 sm:mt-10">{children}</div>
        </div>
        <div className="min-w-0">{aside}</div>
      </div>
    </main>
  );
}
