import { useState } from "react";
import type { AdminSection } from "./admin-sections";

interface SectionOverride {
  /** Route section the user was looking at when they pressed a tab. */
  from: AdminSection | null;
  section: AdminSection;
}

/**
 * Active admin console section, derived during render: a deep link wins until
 * the user presses a tab, and a new deep link invalidates the local override.
 */
export function useAdminSection(routeSection?: AdminSection | null): {
  section: AdminSection;
  setSection: (section: AdminSection) => void;
} {
  const [override, setOverride] = useState<SectionOverride | null>(null);
  const from = routeSection ?? null;
  const section = override && override.from === from ? override.section : (from ?? "users");
  return {
    section,
    setSection: (next) => setOverride({ from, section: next }),
  };
}
