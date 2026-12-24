import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchPreferences,
  fetchProfile,
  updatePreferences,
  updateDisplayName,
  updateLocale,
  updateBartenderModeEnabled,
  type Profile,
  type Theme,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";

export const preferencesQueryKey = ["preferences"] as const;
export const profileQueryKey = ["profile"] as const;

export function usePreferences() {
  const { session } = useSession();
  return useQuery({
    queryKey: preferencesQueryKey,
    queryFn: () => fetchPreferences(supabase),
    // Owner scoped row: wait for the guest session bootstrap.
    enabled: session !== null,
  });
}

// `retry` lets a page fail fast (Service uses 1, spec 0038 AC-6); unset keeps
// the client default.
export function useProfile({ retry }: { retry?: number } = {}) {
  return useQuery({
    queryKey: profileQueryKey,
    queryFn: () => fetchProfile(supabase),
    ...(retry === undefined ? {} : { retry }),
  });
}

export function useUpdateDisplayName() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (rawValue: string) => updateDisplayName(supabase, rawValue),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileQueryKey }),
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
