"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  addPantryItems,
  scanShelf,
  type Locale,
  type ShelfScanResult,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { processPhoto } from "@/comments/process-photo";
import { drinkIdeasQueryKeyPrefix } from "@/drink-ideas/use-drink-ideas";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { pantryQueryKeyPrefix } from "./use-pantry";
import { offlineGuarded, whenOnline } from "@/offline/offline-guard";
import { unlockIngredientsQueryKeyPrefix } from "./use-unlock-ingredients";

const recommendationsQueryKeyPrefix = ["recommendations"] as const;
const DATA_URL_PREFIX = /^data:[^,]*,/;

/** A Blob as base64, without the `data:` prefix. */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result.replace(DATA_URL_PREFIX, ""))
        : reject(new Error("unreadable photo"));
    reader.onerror = () => reject(reader.error ?? new Error("unreadable photo"));
    reader.readAsDataURL(blob);
  });
}

export type ShrunkPhoto = { data: string; error: null } | { data: null; error: "process_failed" };

/**
 * Spec 0074 AC-1: shrink on the device (1600 px JPEG, EXIF dropped, HEIC
 * converted) with the comment photo pipeline, then base64 it.
 */
export async function shrinkPhoto(file: File): Promise<ShrunkPhoto> {
  const processed = await processPhoto(file);
  if (processed.error !== null) return { data: null, error: "process_failed" };
  try {
    return { data: await blobToBase64(processed.data.blob), error: null };
  } catch {
    return { data: null, error: "process_failed" };
  }
}

/** Sends one shrunk photo to scan-shelf in the current locale and mode. */
export function useScanShelf() {
  const locale = useLocale() as Locale;
  const { mocktailsOnly } = useMocktailsQuery();

  return useMutation<ShelfScanResult, Error, string>({
    mutationFn: (imageBase64) => scanShelf(supabase, { imageBase64, locale, mocktailsOnly }),
  });
}

/** Spec 0074 AC-6: one batch upsert of the checked ids, then a pantry refresh. */
export function useAddPantryItems() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, readonly string[]>({
    ...offlineGuarded,
    mutationFn: (ingredientIds) => whenOnline(() => addPantryItems(supabase, ingredientIds)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pantryQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: drinkIdeasQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: recommendationsQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix });
    },
  });
}
