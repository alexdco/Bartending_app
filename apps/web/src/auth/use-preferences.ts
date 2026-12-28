"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchDisplayNameState,
  fetchPreferences,
  fetchProfile,
  type DisplayNameState,
  updatePreferences,
  updateDisplayName,
  updateLocale,
  updateBartenderModeEnabled,
  type Profile,
  type Theme,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useSession } from "./use-session";

export const preferencesQueryKey = ["preferences"] as const;
export const profileQueryKey = ["profile"] as const;

export function usePreferences() {
  return useQuery({
    queryKey: preferencesQueryKey,
    queryFn: () => fetchPreferences(supabase),
  });
}

// `retry` lets a page fail fast (Service uses 1, spec 0038 AC-6); unset keeps
// the client default. The profile is owner scoped, so it waits for the guest
// session like the pantry does: fetched earlier, it runs with no user, and the
// sign in cache clear in Providers drops it mid flight, leaving its observers
// pending for good.
export function useProfile({ retry }: { retry?: number } = {}) {
  const { session } = useSession();
  return useQuery({
    queryKey: profileQueryKey,
    queryFn: () => fetchProfile(supabase),
    enabled: session !== null,
    ...(retry === undefined ? {} : { retry }),
  });
}

export const displayNameStateQueryKey = ["display-name-state"] as const;

/** How often the account page checks a pending name (spec 0068 AC-11). */
export const DISPLAY_NAME_POLL_INTERVAL_MS = 5_000;

/**
 * The caller's approved name and candidate (spec 0068 AC-11). While `poll`
 * is on and the candidate is pending it refetches every 5 seconds; the page
 * turns `poll` off after its 2 minute window.
 */
export function useDisplayNameState({ poll }: { poll: boolean }) {
  return useQuery({
    queryKey: displayNameStateQueryKey,
    queryFn: async (): Promise<DisplayNameState> => {
      const result = await fetchDisplayNameState(supabase);
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    refetchInterval: (query) =>
      poll && query.state.data?.status === "pending" ? DISPLAY_NAME_POLL_INTERVAL_MS : false,
  });
}

export function useUpdateDisplayName() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (rawValue: string) => updateDisplayName(supabase, rawValue),
    onSuccess: (result) => {
      if (result.data) {
        const { displayName, pendingDisplayName } = result.data;
        queryClient.setQueryData<DisplayNameState>(displayNameStateQueryKey, (old) => ({
          displayName,
          pendingDisplayName,
          status: pendingDisplayName === null ? null : "pending",
          nextRenameAt: old?.nextRenameAt ?? null,
        }));
      }
      void queryClient.invalidateQueries({ queryKey: displayNameStateQueryKey });
      return queryClient.invalidateQueries({ queryKey: profileQueryKey });
    },
  });
}

export function useUpdateLocale() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (locale: string) => updateLocale(supabase, locale),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileQueryKey }),
  });
}

export function useUpdateBartenderModeEnabled() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (enabled: boolean) => updateBartenderModeEnabled(supabase, enabled),
    onMutate: async (enabled) => {
      await queryClient.cancelQueries({ queryKey: profileQueryKey });
      const previousProfile = queryClient.getQueryData<Profile>(profileQueryKey);
      queryClient.setQueryData<Profile>(
        profileQueryKey,
        (old) => old && { ...old, bartenderModeEnabled: enabled },
      );
      return { previousProfile };
    },
    onError: (_error, _enabled, context) => {
      if (context) {
        queryClient.setQueryData(profileQueryKey, context.previousProfile);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: profileQueryKey }),
  });
}

export function useUpdatePreference() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (theme: Theme) => updatePreferences(supabase, theme),
    onMutate: async (theme) => {
      await queryClient.cancelQueries({ queryKey: preferencesQueryKey });
      const previousTheme = queryClient.getQueryData<Theme>(preferencesQueryKey);
      queryClient.setQueryData(preferencesQueryKey, theme);
      return { previousTheme };
    },
    onError: (_error, _theme, context) => {
      if (context) {
        queryClient.setQueryData(preferencesQueryKey, context.previousTheme);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: preferencesQueryKey }),
  });
}
