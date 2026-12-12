import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

export type AnnouncementPriority = "polite" | "assertive";

export interface StatusState {
  message: string;
  priority: AnnouncementPriority;
  visible: boolean;
  id: number;
}

export interface AnnounceOptions {
  debounceMs?: number;
  visible?: boolean;
}

const INITIAL_STATUS_STATE: StatusState = {
  message: "",
  priority: "polite",
  visible: false,
  id: 0,
};

export function useStatusAnnouncer() {
  const [statusState, setStatusState] = useState<StatusState>(INITIAL_STATUS_STATE);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const commitAnnouncement = useCallback(
    (message: string, priority: AnnouncementPriority, visible: boolean) => {
      const trimmed = message.trim();
      if (!trimmed) return;

      seqRef.current += 1;
      setStatusState({
        message: trimmed,
        priority,
        visible,
        id: seqRef.current,
      });

      if (Platform.OS === "ios") {
        AccessibilityInfo.announceForAccessibility(trimmed);
      }
    },
    []
  );

  const announce = useCallback(
    (
      message: string,
      priority: AnnouncementPriority = "polite",
      options?: AnnounceOptions
    ) => {
      clearPendingTimer();
      const visible = options?.visible ?? false;
      const debounceMs = options?.debounceMs ?? 0;

      if (debounceMs > 0) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          commitAnnouncement(message, priority, visible);
        }, debounceMs);
      } else {
        commitAnnouncement(message, priority, visible);
      }
    },
    [clearPendingTimer, commitAnnouncement]
  );

  const clearStatus = useCallback(() => {
    clearPendingTimer();
    setStatusState((prev) => ({
      ...prev,
      message: "",
      visible: false,
    }));
  }, [clearPendingTimer]);

  useEffect(() => {
    return () => {
      clearPendingTimer();
    };
  }, [clearPendingTimer]);

  return {
    statusState,
    announce,
    clearStatus,
  };
}
