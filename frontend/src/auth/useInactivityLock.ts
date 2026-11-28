import { useEffect } from "react";
import { useAuth } from "./AuthContext";

const INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000;
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "touchstart", "scroll"] as const;

export function useInactivityLock(): void {
  const { state, lock } = useAuth();

  useEffect(() => {
    if (state !== "authenticated") return;

    let timeout: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        void lock().catch((error: unknown) => {
          console.error("Unable to end inactive session:", error);
        });
      }, INACTIVITY_TIMEOUT_MS);
    };

    ACTIVITY_EVENTS.forEach((event) =>
      window.addEventListener(event, resetTimer, { passive: true }),
    );
    resetTimer();

    return () => {
      clearTimeout(timeout);
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, resetTimer));
    };
  }, [state, lock]);
}
