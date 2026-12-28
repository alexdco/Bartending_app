"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useProfile } from "@/auth/use-preferences";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { usePathname, useRouter } from "@/i18n/navigation";
import { MocktailsHiddenArea } from "@/mocktails/mocktails-hidden-area";
import { useGuestSessionFailure } from "@/starter-kit/use-guest-session-failure";

const INVITE_ACCEPT_PATH = "/service/invite";
const PROFILE_RETRY = 1;

// Spec 0063 AC-11: every /service route shows the notice in mocktails only
// mode (the invite accept page too).
export default function ServiceLayout({ children }: { children: React.ReactNode }) {
  return (
    <MocktailsHiddenArea>
      <ServiceGate>{children}</ServiceGate>
    </MocktailsHiddenArea>
  );
}

// Spec 0038 AC-6: Service is never blank. This layout owns the profile
// loading and error state; the page owns the current bar's. `retry: 1` so a
// failure shows within about a second.
function ServiceGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("service");
  const tCommon = useTranslations("common");
  const profileQuery = useProfile({ retry: PROFILE_RETRY });
  // The profile waits for the guest session, so when Providers cannot create
  // one the query never runs. Show the error with Retry instead of a spinner
  // that never ends.
  const guestSession = useGuestSessionFailure();
  const profile = profileQuery.data;
  const isInviteAccept = pathname === INVITE_ACCEPT_PATH;
  // The nav's own `useProfile()` usually starts this shared query first, and
  // TanStack keeps the retry count of whichever observer started the fetch
  // (the default 3, about 7 seconds). So fail fast here from the failure
  // count instead of waiting for `isError`. A failed background refetch also
  // sets `isError`, but the cached profile is still good, so the screen stays.
  const profileFailed =
    (profileQuery.isError && profile === undefined) ||
    (profileQuery.isPending && profileQuery.failureCount > PROFILE_RETRY);

  useEffect(() => {
    if (isInviteAccept || profileQuery.isPending) {
      return;
    }
    if (profile && !profile.bartenderModeEnabled) {
      router.replace("/");
    }
  }, [isInviteAccept, profileQuery.isPending, profile, router]);

  if (isInviteAccept) {
    return children;
  }

  if (profileFailed || guestSession.failed) {
    const retry = guestSession.failed ? guestSession.retry : () => void profileQuery.refetch();
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col px-four py-six">
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("loadFailed")}
          action={<Button onClick={retry}>{tCommon("retry")}</Button>}
        />
      </div>
    );
  }

  // Loading, or about to redirect a user with bartender mode turned off.
  if (profileQuery.isPending || (profile && !profile.bartenderModeEnabled)) {
    return (
      <div className="flex justify-center py-six">
        <Spinner label={t("loading")} />
      </div>
    );
  }

  return children;
}
