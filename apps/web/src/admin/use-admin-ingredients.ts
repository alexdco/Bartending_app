"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAdminIngredients,
  setIngredientAllergens,
  setIngredientPriceTier,
  setIngredientStrength,
  setIngredientSyrupKind,
  type AllergenSelection,
  type IngredientStrengthValue,
  type PriceTier,
  type SetIngredientPriceTierResult,
  type SyrupKind,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { isBrowserOffline, offlineGuarded } from "@/offline/offline-guard";

const ADMIN_INGREDIENTS_KEY = ["ingredients", "admin-list"] as const;

export function useAdminIngredients(
  query: string,
  notReviewedOnly: boolean,
  page: number,
  priceTierUnsetOnly = false,
) {
  return useQuery({
    queryKey: [...ADMIN_INGREDIENTS_KEY, query, notReviewedOnly, priceTierUnsetOnly, page],
    queryFn: () =>
      fetchAdminIngredients(supabase, { query, notReviewedOnly, priceTierUnsetOnly, page }),
    placeholderData: keepPreviousData,
  });
}

/**
 * Saves one row (spec 0043 AC-11). The list is marked stale without a
 * refetch, so a saved row stays in view (even under the "not reviewed"
 * filter) until the next page change or filter change.
 */
export function useSetIngredientAllergens(ingredientId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (selection: AllergenSelection) =>
      setIngredientAllergens(supabase, ingredientId, selection),
    onSuccess: (result) => {
      if (!result.error) {
        queryClient.invalidateQueries({ queryKey: ADMIN_INGREDIENTS_KEY, refetchType: "none" });
      }
    },
  });
}

/**
 * Saves one row's Strength field (spec 0078 AC-11). Like the allergen save,
 * the list is marked stale without a refetch; the next page or filter change
 * reads the row again, so a changed category shows its new field then.
 */
export function useSetIngredientStrength(ingredientId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (value: IngredientStrengthValue) =>
      setIngredientStrength(supabase, ingredientId, value),
    onSuccess: (result) => {
      if (result.ok) {
        queryClient.invalidateQueries({ queryKey: ADMIN_INGREDIENTS_KEY, refetchType: "none" });
      }
    },
  });
}

/** Spec 0082 AC-12: the Syrup kind select; is_admin is checked in the RPC. */
export function useSetIngredientSyrupKind(ingredientId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (kind: SyrupKind | null) => setIngredientSyrupKind(supabase, ingredientId, kind),
    onSuccess: (result) => {
      if (result.ok) {
        queryClient.invalidateQueries({ queryKey: ADMIN_INGREDIENTS_KEY, refetchType: "none" });
      }
    },
  });
}

/**
 * Spec 0107 AC-13: the price tier select; is_admin is checked in the RPC.
 * Unlike the edits above, a successful save refetches the list, so the row
 * shows the stored tier (and leaves the "Price tier: Not set" filter).
 */
export function useSetIngredientPriceTier(ingredientId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    // Offline, fail at once with the `network` reason (the row reverts and
    // shows it) instead of pausing and replaying the save on reconnect.
    ...offlineGuarded,
    mutationFn: (tier: PriceTier | null): Promise<SetIngredientPriceTierResult> =>
      isBrowserOffline()
        ? Promise.resolve({ ok: false, reason: "network" })
        : setIngredientPriceTier(supabase, ingredientId, tier),
    onSuccess: (result) => {
      if (result.ok) {
        return queryClient.invalidateQueries({ queryKey: ADMIN_INGREDIENTS_KEY });
      }
      return undefined;
    },
  });
}
