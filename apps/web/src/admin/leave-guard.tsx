"use client";

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";

// Unsaved changes guard for the admin article editor (spec 0069 AC-13). The
// App Router has no route change event, so this covers what it can: closing
// the tab or reloading (beforeunload), the browser Back button (popstate),
// and the admin links that call useConfirmLeave (AdminNav, the Back link).
// Links outside the admin area are not guarded.

interface LeaveGuard {
  /** The editor registers a check; null when nothing is unsaved. */
  readonly register: (message: string | null) => void;
  /** True when it's fine to leave (nothing unsaved, or the admin confirmed). */
  readonly confirmLeave: () => boolean;
}

const LeaveGuardContext = createContext<LeaveGuard>({
  register: () => {},
  confirmLeave: () => true,
});

export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const message = useRef<string | null>(null);

  const register = useCallback((next: string | null) => {
    message.current = next;
  }, []);

  const confirmLeave = useCallback(
    () => message.current === null || window.confirm(message.current),
    [],
  );

  return (
    <LeaveGuardContext.Provider value={{ register, confirmLeave }}>
      {children}
    </LeaveGuardContext.Provider>
  );
}

export function useConfirmLeave(): () => boolean {
  return useContext(LeaveGuardContext).confirmLeave;
}

/**
 * Used by the editor. While `dirty`, it asks before the tab closes or reloads,
 * and keeps one extra history entry so the browser Back button lands on this
 * page first and can ask. Once the form is clean again, Back skips that entry.
 */
export function useLeaveGuard(dirty: boolean, message: string): void {
  const { register } = useContext(LeaveGuardContext);
  const dirtyRef = useRef(dirty);
  const guardEntry = useRef(false);

  useEffect(() => {
    dirtyRef.current = dirty;
    register(dirty ? message : null);
    if (dirty && !guardEntry.current) {
      window.history.pushState(window.history.state, "", window.location.href);
      guardEntry.current = true;
    }
  }, [dirty, message, register]);

  useEffect(() => () => register(null), [register]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };

    const onPopState = () => {
      if (!guardEntry.current) return;
      if (dirtyRef.current && !window.confirm(message)) {
        // Stay: put the guard entry back.
        window.history.pushState(window.history.state, "", window.location.href);
        return;
      }
      guardEntry.current = false;
      dirtyRef.current = false;
      register(null);
      window.history.back();
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
    };
  }, [message, register]);
}
