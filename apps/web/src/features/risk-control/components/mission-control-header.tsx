"use client";

import type * as React from "react";
import type { RiskControlTranslate } from "../translations";

/** Mission Control page header; the screen owns layout, this owns the copy. */
export function MissionControlHeader({
  translate,
}: {
  translate: RiskControlTranslate;
}): React.JSX.Element {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
        {translate("overview.title")}
      </h1>
      <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
        {translate("overview.description")}
      </p>
    </header>
  );
}
