import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import {
  buildAccountLinkedEvent,
  buildSignedInEvent,
  changeEmail,
  deleteAccount,
  requestPasswordReset,
  signInWithPassword,
  signOutToAnonymous,
  signUpWithPassword,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { supabase } from "@/lib/supabase";
import { useActiveLocale } from "@/i18n";

export function useSignUp() {
  return useMutation({
    mutationFn: ({ email, password, name }: { email: string; password: string; name?: string }) =>
      signUpWithPassword(supabase, email, password, name),
    // Spec 0044 AC-12.
    onSuccess: () => {
      const event = buildAccountLinkedEvent({ method: "email" });
      track(event.name, event.properties);
    },
  });
}

export function useSignIn() {
  const queryClient = useQueryClient();
  const locale = useActiveLocale();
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

export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => signOutToAnonymous(supabase),
    onSuccess: () => queryClient.clear(),
  });
}

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: (email: string) =>
      requestPasswordReset(supabase, email, Linking.createURL("auth/callback")),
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
