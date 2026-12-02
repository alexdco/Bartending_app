"use client";

import { useCallback, useEffect, useState } from "react";
import { ensureAnonymousSession } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";

// Providers bootstraps the guest session and only logs a failure. Spec 0077
// AC-13 wants an error with Retry when it cannot be created, so this treats a
// session still missing after a grace period as failed. Retry calls
// ensureAnonymousSession itself (a no op when a session exists by then).
const GUEST_SESSION_GRACE_MS = 8000;

export function useGuestSessionFailure() {
  const { session, isLoading } = useSession();
  const [timedOut, setTimedOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const waiting = !isLoading && session === null && !retrying;

  useEffect(() => {
    if (!waiting) {
      return;
    }
    const timer = setTimeout(() => setTimedOut(true), GUEST_SESSION_GRACE_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  const retry = useCallback(() => {
    setRetrying(true);
    setTimedOut(false);
    ensureAnonymousSession(supabase)
      .catch(() => setTimedOut(true))
      .finally(() => setRetrying(false));
  }, []);

  return { failed: timedOut && session === null && !retrying, retry };
}
