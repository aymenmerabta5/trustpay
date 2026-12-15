"use client";

import { MonitoringAlerts } from "./monitoring-alerts";
import { MonitoringChain } from "./monitoring-chain";
import { MonitoringModels } from "./monitoring-models";
import { MonitoringSummary } from "./monitoring-summary";
import type { MonitoringDashboardProps } from "./monitoring-types";

/**
 * Monitoring dashboard composition. It is a pure view: every datum and
 * callback comes from the feature-root container (`fraud-screen.tsx`), which
 * owns the queries, mutations and their lifecycle.
 */
export function MonitoringDashboard({
  translate,
  snapshot,
  alerts,
  models,
  failsafeEvents,
  verification,
  pending,
  onRun,
  onAcknowledge,
  onActivate,
  onShadow,
  onRollback,
  onVerify,
}: MonitoringDashboardProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <MonitoringSummary
        translate={translate}
        snapshot={snapshot}
        pending={pending}
        onRun={onRun}
      />
      <MonitoringAlerts
        translate={translate}
        alerts={alerts}
        pending={pending}
        onAcknowledge={onAcknowledge}
      />
      <MonitoringModels
        translate={translate}
        models={models}
        pending={pending}
        onActivate={onActivate}
        onShadow={onShadow}
        onRollback={onRollback}
      />
      <MonitoringChain
        translate={translate}
        verification={verification}
        failsafeEvents={failsafeEvents}
        pending={pending}
        onVerify={onVerify}
      />
    </div>
  );
}
