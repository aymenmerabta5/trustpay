import { useHeaderIdentity, useMaintenanceStatus } from "./queries";
import { shouldShowMaintenanceGate } from "./maintenance-model";

/**
 * Root maintenance workflow: confirms the deployment state before hiding the
 * app, and keeps administrators inside (their bypass mirrors the web token
 * access). Views only receive the resulting boolean.
 */
export function useMaintenanceGate(): { showMaintenance: boolean } {
  const { isAdmin } = useHeaderIdentity();
  const status = useMaintenanceStatus();
  return {
    showMaintenance: shouldShowMaintenanceGate({ enabled: status.data === true, isAdmin }),
  };
}
