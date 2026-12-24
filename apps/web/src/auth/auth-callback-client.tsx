"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import {
  applyGuestLocale,
  AuthError,
  buildAccountLinkedEvent,
  buildSignedInEvent,
  completeOAuthRedirect,
  guestHasData,
  isOAuthIntent,
  isOAuthProvider,
  prefillDisplayName,
  providerDisplayName,
  readOAuthRedirect,
  type AuthErrorReason,
  type Locale,
  type OAuthIntent,
  type OAuthProvider,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { supabase } from "@/lib/supabase";
import { useStartProviderSignIn } from "./use-auth-mutations";

// The browser Supabase client exchanges a provider `code` on load and then
// strips it from the URL, so read the URL the page landed on, captured as
// this module evaluates (before that exchange can finish). A reload after a
// success then has no code, which is what keeps analytics from firing twice.
const LANDING_URL =
  typeof window !== "undefined" && window.location.pathname.includes("/auth/callback")
    ? window.location.href
    : null;

function landingUrl(): string {
  return LANDING_URL ?? window.location.href;
}

export function AuthCallbackClient() {
  const searchParams = useSearchParams();
  const provider = searchParams.get("provider");
  const intent = searchParams.get("intent");

  // Spec 0044: a callback without `provider` keeps today's email
  // confirmation and recovery behavior unchanged (AC-14).
  if (isOAuthProvider(provider)) {
    return (
      <ProviderCallback provider={provider} intent={isOAuthIntent(intent) ? intent : "link"} />
    );
  }

  return <EmailCallback code={searchParams.get("code")} />;
}

function EmailCallback({ code }: { code: string | null }) {
  const t = useTranslations("account");
  const router = useRouter();
  const [linkExpired, setLinkExpired] = useState(!code);

  useEffect(() => {
    if (!code) {
      return;
    }

    let isRecovery = false;
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        isRecovery = true;
      }
    });

    supabase.auth
      .exchangeCodeForSession(code)
      .then(async ({ error: exchangeError }) => {
        if (exchangeError) {
          subscription.subscription.unsubscribe();
          setLinkExpired(true);
          return;
        }

        // Linking an anonymous account swaps auth.users.is_anonymous to
        // false, but the JWT just issued by exchangeCodeForSession can still
        // carry the pre-link claim; force a refresh so RLS checks reading
        // auth.jwt() ->> 'is_anonymous' (e.g. bars_insert) see the update
        // immediately instead of only after the token's next natural
        // rotation.
        await supabase.auth.refreshSession();
        subscription.subscription.unsubscribe();

        router.replace(isRecovery ? "/account/reset-password" : "/account");
      })
      .catch(() => {
        subscription.subscription.unsubscribe();
        setLinkExpired(true);
      });

    return () => subscription.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (linkExpired) {
    return (
      <div className="flex flex-1 items-center justify-center p-six">
        <EmptyState title={t("linkExpiredTitle")} description={t("linkExpiredDescription")} />
      </div>
    );
  }

  return (
    <div className="flex flex-1 items-center justify-center p-six">
      <Spinner label={t("signingYouIn")} />
    </div>
  );
}

/** Spec 0044 web callback states. */
type ProviderCallbackState =
  | { readonly kind: "exchanging" }
  | { readonly kind: "conflict_warning" }
  | { readonly kind: "signing_in" }
  | { readonly kind: "error"; readonly reason: AuthErrorReason };

function reasonOf(error: unknown): AuthErrorReason {
  return error instanceof AuthError ? error.reason : "network_error";
}

function ProviderCallback({ provider, intent }: { provider: OAuthProvider; intent: OAuthIntent }) {
  const t = useTranslations("account");
  const router = useRouter();
  const queryClient = useQueryClient();
  const locale = useLocale() as Locale;
  const startSignIn = useStartProviderSignIn();
  const [state, setState] = useState<ProviderCallbackState>({ kind: "exchanging" });
  // The single use code exchange must run once, even under strict mode.
  const started = useRef(false);

  // AC-2: the anonymous session stays in place until the provider returns
  // and its code replaces it, so a cancel on this second prompt keeps the guest.
  const signInInstead = () => {
    setState({ kind: "signing_in" });
    startSignIn.mutate(provider, {
      onError: (error) => setState({ kind: "error", reason: reasonOf(error) }),
    });
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const redirect = readOAuthRedirect(landingUrl());

    const finish = async (code: string) => {
      const user = await completeOAuthRedirect(supabase, provider, code);
      queryClient.clear();
      await prefillDisplayName(supabase, providerDisplayName(user));
      if (intent === "signin") {
        await applyGuestLocale(supabase, locale).catch(() => undefined);
      }
      const event =
        intent === "link"
          ? buildAccountLinkedEvent({ method: provider })
          : buildSignedInEvent({ method: provider });
      track(event.name, event.properties);
      router.replace("/account");
    };

    const run = async () => {
      switch (redirect.kind) {
        case "none":
          // A reload after success (the code is gone): nothing left to do.
          router.replace("/account");
          return;
        case "code":
          await finish(redirect.code);
          return;
        case "error":
          if (redirect.reason === "oauth_cancelled") {
            router.replace("/account");
            return;
          }
          if (redirect.reason === "identity_already_exists" && intent === "link") {
            if (await guestHasData(supabase)) {
              setState({ kind: "conflict_warning" });
            } else {
              signInInstead();
            }
            return;
          }
          if (redirect.reason === "provider_unavailable") {
            // Sentry is not installed in the web app yet; log for now.
            console.error("Provider sign in unavailable", provider, redirect.errorCode);
          }
          setState({ kind: "error", reason: redirect.reason });
          return;
      }
    };

    run().catch((error: unknown) => setState({ kind: "error", reason: reasonOf(error) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state.kind === "conflict_warning") {
    return (
      <div className="flex flex-1 items-center justify-center p-six">
        <Card>
          <div
            role="alertdialog"
            aria-modal="false"
            aria-labelledby="provider-conflict-heading"
            aria-describedby="provider-conflict-message"
            className="flex max-w-md flex-col gap-three"
          >
            <Text variant="heading" as="h1" id="provider-conflict-heading">
              {t("conflictHeading")}
            </Text>
            <div id="provider-conflict-message" className="flex flex-col gap-two">
              <Text variant="body">
                {provider === "google" ? t("conflictMessageGoogle") : t("conflictMessageApple")}
              </Text>
              <Text variant="bodySmall" muted>
                {provider === "google" ? t("conflictReauthGoogle") : t("conflictReauthApple")}
              </Text>
            </div>
            <div className="flex flex-wrap gap-two">
              <Button onClick={signInInstead}>{t("conflictContinue")}</Button>
              <Button variant="secondary" onClick={() => router.replace("/account")}>
                {t("conflictCancel")}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  if (state.kind === "error") {
    const description =
      state.reason === "provider_unavailable"
        ? provider === "google"
          ? t("providerUnavailableGoogle")
          : t("providerUnavailableApple")
        : t("errorGeneric");
    return (
      <div className="flex flex-1 items-center justify-center p-six">
        <EmptyState
          title={t("providerErrorTitle")}
          description={description}
          action={
            <Link href="/account" className="text-body-small text-text underline">
              {t("backToAccount")}
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-1 items-center justify-center p-six">
      <Spinner label={t("signingYouIn")} />
    </div>
  );
}
