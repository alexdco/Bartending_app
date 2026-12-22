"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  buildAccountLinkedEvent,
  buildSignedInEvent,
  changeEmail,
  deleteAccount,
  requestPasswordReset,
  signInWithPassword,
  signOutToAnonymous,
  signUpWithPassword,
  startOAuthLink,
  startOAuthSignIn,
  type Locale,
  type OAuthIntent,
  type OAuthProvider,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { supabase } from "@/lib/supabase";

const AUTH_CALLBACK_URL =
  typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : "";

/**
 * Spec 0044: where a provider sends the user back. The origin (not the
 * configured site URL) keeps the PKCE verifier and the return on the same
 * host, preview deployments included. The callback reads `provider` and
 * `intent` back; Supabase adds `code` or the error.
 */
export function providerCallbackUrl(provider: OAuthProvider, intent: OAuthIntent): string {
  const url = new URL("/auth/callback", window.location.origin);
  url.searchParams.set("provider", provider);
  url.searchParams.set("intent", intent);
  return url.toString();
}

export function useSignUp() {
  return useMutation({
    mutationFn: ({ email, password, name }: { email: string; password: string; name?: string }) =>
      signUpWithPassword(supabase, email, password, name),
    onSuccess: () => {
      const event = buildAccountLinkedEvent({ method: "email" });
      track(event.name, event.properties);
    },
  });
}

export function useSignIn() {
  const queryClient = useQueryClient();
  const locale = useLocale() as Locale;
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      signInWithPassword(supabase, email, password, locale),
    onSuccess: () => {
      queryClient.clear();
      const event = buildSignedInEvent({ method: "email" });
      track(event.name, event.properties);
    },
  });
}

/** Spec 0044 AC-1: link the provider onto the guest. Navigates away on success. */
export function useStartProviderLink() {
  return useMutation({
    mutationFn: (provider: OAuthProvider) =>
      startOAuthLink(supabase, provider, providerCallbackUrl(provider, "link")),
  });
}

/** Spec 0044 AC-2: the fallback sign in after a conflict. Navigates away on success. */
export function useStartProviderSignIn() {
  return useMutation({
    mutationFn: (provider: OAuthProvider) =>
      startOAuthSignIn(supabase, provider, providerCallbackUrl(provider, "signin")),
  });
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => signOutToAnonymous(supabase),
    onSuccess: () => queryClient.clear(),
  });
}

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: (email: string) => requestPasswordReset(supabase, email, AUTH_CALLBACK_URL),
  });
}

export function useChangeEmail() {
  return useMutation({
    mutationFn: (newEmail: string) => changeEmail(supabase, newEmail),
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: () => deleteAccount(supabase),
  });
}
