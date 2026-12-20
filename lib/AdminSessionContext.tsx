import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, AppStateStatus } from "react-native";
import {
  ADMIN_SESSION_IDLE_TIMEOUT_MS,
  AdminSessionSnapshot,
  clearAdminSession,
  createAdminSession,
  getAdminSession,
  subscribeAdminSession,
  touchAdminSession,
} from "./adminSession";
import {
  changeOwnerPin,
  enrollOwnerPin,
  hasOwnerPin,
  PinVerifyResult,
  verifyOwnerPin,
} from "./pinAuth";

interface AdminSessionContextValue {
  isAuthenticated: boolean;
  sessionToken: string | null;
  expiresAt: number | null;
  hasPin: boolean | null;
  refreshPinStatus: () => Promise<boolean>;
  unlockWithPin: (pin: string) => Promise<PinVerifyResult>;
  enrollPinAndUnlock: (pin: string) => Promise<string>;
  changePin: (currentPin: string, newPin: string) => Promise<PinVerifyResult>;
  touchSession: () => void;
  lockSession: () => void;
}

const AdminSessionContext = createContext<AdminSessionContextValue | null>(null);

export function AdminSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AdminSessionSnapshot>(() => getAdminSession());
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshPinStatus = useCallback(async () => {
    const enrolled = await hasOwnerPin();
    setHasPin(enrolled);
    return enrolled;
  }, []);

  useEffect(() => {
    void refreshPinStatus();
  }, [refreshPinStatus]);

  useEffect(() => {
    return subscribeAdminSession((next) => {
      setSession(next);
    });
  }, []);

  // Auto-lock on idle timeout
  useEffect(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (!session.isAuthenticated || session.expiresAt === null) {
      return;
    }
    const remainingMs = Math.max(0, session.expiresAt - Date.now());
    idleTimerRef.current = setTimeout(() => {
      clearAdminSession();
    }, remainingMs);

    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [session.isAuthenticated, session.expiresAt]);

  // Auto-lock on AppState background / inactive transitions
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === "background" || nextState === "inactive") {
        clearAdminSession();
      }
    };
    const subscription = AppState.addEventListener("change", handleAppStateChange);
    return () => {
      subscription.remove();
    };
  }, []);

  const unlockWithPin = useCallback(async (pin: string): Promise<PinVerifyResult> => {
    const result = await verifyOwnerPin(pin);
    if (result.ok) {
      createAdminSession(ADMIN_SESSION_IDLE_TIMEOUT_MS);
    }
    return result;
  }, []);

  const enrollPinAndUnlock = useCallback(async (pin: string): Promise<string> => {
    await enrollOwnerPin(pin);
    setHasPin(true);
    return createAdminSession(ADMIN_SESSION_IDLE_TIMEOUT_MS);
  }, []);

  const changePin = useCallback(async (currentPin: string, newPin: string): Promise<PinVerifyResult> => {
    const result = await changeOwnerPin(currentPin, newPin);
    if (result.ok) {
      touchAdminSession(ADMIN_SESSION_IDLE_TIMEOUT_MS);
    }
    return result;
  }, []);

  const touchSession = useCallback(() => {
    touchAdminSession(ADMIN_SESSION_IDLE_TIMEOUT_MS);
  }, []);

  const lockSession = useCallback(() => {
    clearAdminSession();
  }, []);

  const value = useMemo<AdminSessionContextValue>(
    () => ({
      isAuthenticated: session.isAuthenticated,
      sessionToken: session.token,
      expiresAt: session.expiresAt,
      hasPin,
      refreshPinStatus,
      unlockWithPin,
      enrollPinAndUnlock,
      changePin,
      touchSession,
      lockSession,
    }),
    [
      session.isAuthenticated,
      session.token,
      session.expiresAt,
      hasPin,
      refreshPinStatus,
      unlockWithPin,
      enrollPinAndUnlock,
      changePin,
      touchSession,
      lockSession,
    ]
  );

  return <AdminSessionContext.Provider value={value}>{children}</AdminSessionContext.Provider>;
}

export function useAdminSession(): AdminSessionContextValue {
  const ctx = useContext(AdminSessionContext);
  if (!ctx) {
    throw new Error("useAdminSession must be used within an AdminSessionProvider");
  }
  return ctx;
}
