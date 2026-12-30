"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  clearAdminSubstitutesReview,
  fetchAdminSubstituteDetail,
  fetchAdminSubstituteList,
  fetchSubstituteCandidates,
  saveAdminSubstitutes,
  type AdminSubstituteListFilters,
  type AdminSubstituteWriteResult,
  type RankedSubstitute,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { isBrowserOffline, OFFLINE_ERROR_MESSAGE, offlineGuarded } from "@/offline/offline-guard";

// Spec 0086 AC-10: offline, a write fails at once (the editor shows the error
// and keeps every unsaved edit) instead of pausing and replaying on reconnect.
const offlineResult: AdminSubstituteWriteResult = { ok: false, message: OFFLINE_ERROR_MESSAGE };

// Spec 0087: the Swaps list, the editor detail, and the add swap candidates.
const ADMIN_SUBSTITUTES_KEY = ["ingredient-substitutes", "admin"] as const;
const listKey = [...ADMIN_SUBSTITUTES_KEY, "list"] as const;
const detailKey = (ingredientId: string) =>
  [...ADMIN_SUBSTITUTES_KEY, "detail", ingredientId] as const;
const candidatesKey = [...ADMIN_SUBSTITUTES_KEY, "candidates"] as const;

/** One page of the Swaps list (AC-2); the last page stays shown while the next loads. */
export function useAdminSubstituteList(filters: AdminSubstituteListFilters) {
  return useQuery({
    queryKey: [...listKey, filters],
    queryFn: () => fetchAdminSubstituteList(supabase, filters),
    placeholderData: keepPreviousData,
  });
}

/** The editor's ingredient and swaps (AC-3). The result union carries not found and errors. */
export function useAdminSubstituteDetail(ingredientId: string) {
  return useQuery({
    queryKey: detailKey(ingredientId),
    queryFn: () => fetchAdminSubstituteDetail(supabase, ingredientId),
  });
}

/** Every ingredient for the Add swap picker (AC-5), cached for 5 minutes. */
export function useSubstituteCandidates() {
  return useQuery({
    queryKey: candidatesKey,
    queryFn: () => fetchSubstituteCandidates(supabase),
    staleTime: 5 * 60 * 1000,
  });
}

function useInvalidateAfterWrite(ingredientId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: detailKey(ingredientId) }),
      queryClient.invalidateQueries({ queryKey: listKey }),
    ]);
}

/** Saves the whole list (AC-6); on success the detail reloads from the database. */
export function useSaveAdminSubstitutes(ingredientId: string) {
  const invalidate = useInvalidateAfterWrite(ingredientId);
  return useMutation({
    ...offlineGuarded,
    mutationFn: (swaps: readonly RankedSubstitute[]): Promise<AdminSubstituteWriteResult> =>
      isBrowserOffline()
        ? Promise.resolve(offlineResult)
        : saveAdminSubstitutes(supabase, ingredientId, swaps),
    onSuccess: async (result) => {
      if (result.ok) await invalidate();
    },
  });
}

/** Mark as not reviewed (AC-7). */
export function useClearAdminSubstitutesReview(ingredientId: string) {
  const invalidate = useInvalidateAfterWrite(ingredientId);
  return useMutation({
    ...offlineGuarded,
    mutationFn: (): Promise<AdminSubstituteWriteResult> =>
      isBrowserOffline()
        ? Promise.resolve(offlineResult)
        : clearAdminSubstitutesReview(supabase, ingredientId),
    onSuccess: async (result) => {
      if (result.ok) await invalidate();
    },
  });
}
