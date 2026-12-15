"use client";

import {
  SUSPICION_FACTOR_MESSAGE_KEYS,
  SUSPICION_METER_CLASSES,
  clampSuspicionScore,
} from "../models";
import type { AdminUsersTranslate } from "../translations";
import type { AdminUserSuspicion } from "../types";

export interface SuspicionIndexProps {
  suspicion: AdminUserSuspicion;
  translate: AdminUsersTranslate;
}

/** Accessible 0-100 meter with the factor breakdown behind the score. */
export function SuspicionIndex({ suspicion, translate }: SuspicionIndexProps): React.JSX.Element {
  const score = clampSuspicionScore(suspicion.score);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium">{translate("about.suspicionLabel")}</h3>
        <span aria-hidden className="text-2xl font-semibold tabular-nums">
          {score}
          <span className="text-sm font-normal text-muted-foreground">/100</span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={translate("about.suspicionLabel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        aria-valuetext={translate("about.suspicionScore", { score })}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={`h-full rounded-full transition-[width] motion-reduce:transition-none ${SUSPICION_METER_CLASSES[suspicion.level]}`}
          style={{ width: `${score}%` }}
        />
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        {translate("about.suspicionDescription")}
      </p>
      <div className="flex flex-col gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {translate("about.factorsTitle")}
        </h4>
        {suspicion.factors.length === 0 ? (
          <p className="text-sm text-muted-foreground">{translate("about.factorNone")}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {suspicion.factors.map((factor) => (
              <li key={factor.code} className="flex items-center justify-between gap-3 text-sm">
                <span>{translate(SUSPICION_FACTOR_MESSAGE_KEYS[factor.code])}</span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums">
                  {translate("about.points", { points: factor.points })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
