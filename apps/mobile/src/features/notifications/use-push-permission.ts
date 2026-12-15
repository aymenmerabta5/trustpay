"use client";
import { useEffect, useState } from "react";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import type { PushPermissionStatus } from "./model";

function pushSupported(): boolean {
  return (Platform.OS === "ios" || Platform.OS === "android") && Device.isDevice;
}

function normalizePermission(value: string): PushPermissionStatus {
  if (value === "granted") return "granted";
  if (value === "denied") return "denied";
  return "undetermined";
}

/**
 * Tracks the OS push permission: reads it on mount, after every permission
 * request (`requestRevision`), and whenever the app becomes active again
 * (e.g. returning from system settings). Web and simulators report
 * `unsupported`.
 */
export function usePushPermission(requestRevision: string | null): PushPermissionStatus {
  const [status, setStatus] = useState<PushPermissionStatus>(() =>
    pushSupported() ? "undetermined" : "unsupported",
  );

  useEffect(() => {
    if (!pushSupported()) return;
    let active = true;
    const read = (): void => {
      void Notifications.getPermissionsAsync()
        .then((permission) => {
          if (active) setStatus(normalizePermission(permission.status));
        })
        .catch(() => undefined);
    };
    read();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") read();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [requestRevision]);

  return status;
}
