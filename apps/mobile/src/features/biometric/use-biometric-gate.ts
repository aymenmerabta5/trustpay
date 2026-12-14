"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import {
  shouldRelockOnBackground,
  shouldShowBiometricGate,
  type BiometricAvailability,
  type BiometricPlatform,
} from "./model";

/**
 * TODO(A12/integrator): `expo-local-authentication` is not in
 * `apps/mobile/package.json` (Wave 1 intentionally adds no new dependency).
 * When the integrator approves adding it (dependency + `expo-local-authentication`
 * plugin entry in `app.json`), replace `probeAvailability` with
 * `LocalAuthentication.hasHardwareAsync()` / `isEnrolledAsync()` and implement
 * `unlock` via `LocalAuthentication.authenticateAsync(...)`. Until then the
 * gate renders its graceful fallback screen and `unlock` behaves exactly like
 * `continueWithFallback`, so no signed-in user is ever locked out.
 */
function probeAvailability(): BiometricAvailability {
  if (Platform.OS === "web") return "unsupported";
  if (Platform.OS !== "ios" && Platform.OS !== "android") return "unsupported";
  return "unavailable";
}

function currentPlatform(): BiometricPlatform {
  if (Platform.OS === "ios" || Platform.OS === "android" || Platform.OS === "web") {
    return Platform.OS;
  }
  return "other";
}

export interface BiometricGateState {
  locked: boolean;
  availability: BiometricAvailability;
  platform: BiometricPlatform;
  /** Real biometric prompt (future, once the dependency lands). */
  unlock: () => void;
  /** Explicit fallback continuation for unavailable devices. */
  continueWithFallback: () => void;
}

export function useBiometricGate(authenticated: boolean): BiometricGateState {
  const [availability] = useState<BiometricAvailability>(probeAvailability);
  const [platform] = useState<BiometricPlatform>(currentPlatform);
  const [unlockedThisSession, setUnlockedThisSession] = useState(false);
  const unlockedRef = useRef(false);

  const unlock = useCallback(() => {
    unlockedRef.current = true;
    setUnlockedThisSession(true);
  }, []);

  // Signing out (or losing the session) resets the unlock for the next user.
  useEffect(() => {
    if (!authenticated) {
      unlockedRef.current = false;
      setUnlockedThisSession(false);
    }
  }, [authenticated]);

  // Re-lock after backgrounding only when a real prompt protects the session;
  // the fallback screen must not trap the user on every foreground return.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (
        nextState === "background" &&
        shouldRelockOnBackground({ availability, wasUnlocked: unlockedRef.current })
      ) {
        unlockedRef.current = false;
        setUnlockedThisSession(false);
      }
    });
    return () => subscription.remove();
  }, [availability]);

  return {
    locked: shouldShowBiometricGate({
      platform,
      authenticated,
      unlockedThisSession,
      availability,
    }),
    availability,
    platform,
    unlock,
    continueWithFallback: unlock,
  };
}
