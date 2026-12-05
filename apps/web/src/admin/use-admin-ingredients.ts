"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAdminIngredients,
  setIngredientAllergens,
  setIngredientStrength,
  setIngredientSyrupKind,
  type AllergenSelection,
  type IngredientStrengthValue,
  type SyrupKind,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";

const ADMIN_INGREDIENTS_KEY = ["ingredients", "admin-list"] as const;

export function useAdminIngredients(query: string, notReviewedOnly: boolean, page: number) {
  return useQuery({
    queryKey: [...ADMIN_INGREDIENTS_KEY, query, notReviewedOnly, page],
    queryFn: () => fetchAdminIngredients(supabase, { query, notReviewedOnly, page }),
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
