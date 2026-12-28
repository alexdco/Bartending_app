import { useEffect } from "react";
import { useProfile } from "@/auth/use-preferences";
import { dismissToTab } from "@/navigation/go-to-tab";

export interface BartenderModeGuardState {
  /** True once the profile loaded and bartender mode is on. */
  allowed: boolean;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

/**
 * Guards a Bartender Mode screen and exposes the profile load state, so a
 * screen can show a spinner or an error with Retry instead of nothing (spec
 * 0038 AC-6). Redirects home once bartenderModeEnabled resolves false.
 */
export function useBartenderModeGuardState({
  retry,
}: { retry?: number } = {}): BartenderModeGuardState {
  const profileQuery = useProfile({ retry });
  const profile = profileQuery.data;
  // Other screens (the header account badge) observe the same profile query
  // without a retry, and TanStack keeps the retry count of whichever observer
  // started the fetch (the default 3, about 7 seconds). So a caller that asks
  // for a smaller retry fails fast from the failure count instead. A failed
  // background refetch also sets `isError`, but the cached profile is still
  // good, so the screen stays.
  const failed =
    (profileQuery.isError && profile === undefined) ||
    (retry !== undefined && profileQuery.isPending && profileQuery.failureCount > retry);

  useEffect(() => {
    if (!profileQuery.isPending && profile && !profile.bartenderModeEnabled) {
      // Every guarded screen sits on the root stack, so this is always a
      // dismissTo. goToTab would ask canDismiss(), which reads the router
      // store; on the first render after a link opens the screen the store has
      // not caught up yet, says false, and navigate pushes a second (tabs) on
      // top, so Android back returns to the guarded screen.
      dismissToTab("/");
    }
  }, [profileQuery.isPending, profile]);

  return {
    allowed: !profileQuery.isPending && !failed && (profile?.bartenderModeEnabled ?? true),
    isPending: profileQuery.isPending && !failed,
    isError: failed,
    refetch: () => void profileQuery.refetch(),
  };
}

/**
 * Guards a Bartender Mode screen: redirects home once bartenderModeEnabled
 * resolves false. Returns whether the caller should render its normal
 * content (false while loading or once redirecting, matching AC-7's "render
 * nothing" rule so a disabled user never briefly sees the real screen).
 */
export function useBartenderModeGuard(): boolean {
  const guard = useBartenderModeGuardState();
  // Unchanged behavior for these screens: a failed profile load still renders.
  return guard.allowed || guard.isError;
}
