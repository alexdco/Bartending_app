import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { addPantryItems, scanShelf, type ShelfScanResult } from "@bartendingapp/shared";

import { processPhoto } from "@/comments/process-photo";
import { drinkIdeasQueryKeyPrefix } from "@/drink-ideas/use-drink-ideas";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import { pantryQueryKeyPrefix } from "./use-pantry";
import { unlockIngredientsQueryKeyPrefix } from "./use-unlock-ingredients";

const recommendationsQueryKeyPrefix = ["recommendations"] as const;

export type PhotoSource = "camera" | "library";

/** One picked photo, nothing (the user backed out), or no camera permission. */
export type PickedPhoto =
  | { readonly asset: ImagePicker.ImagePickerAsset; readonly error: null }
  | { readonly asset: null; readonly error: "canceled" | "camera_denied" };

/** Spec 0074 AC-1: the camera or the photo library, one image. */
export async function pickShelfPhoto(source: PhotoSource): Promise<PickedPhoto> {
  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { asset: null, error: "camera_denied" };
  }

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 1,
    exif: false,
  };
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? { asset, error: null } : { asset: null, error: "canceled" };
}

export type ShrunkPhoto =
  | { readonly data: string; readonly error: null }
  | { readonly data: null; readonly error: "process_failed" };

/**
 * Spec 0074 AC-1: shrink on the device with the comment photo pipeline
 * (1600 px JPEG, rotation applied, EXIF dropped, 5 MB cap) and take the
 * base64 from the same save.
 */
export async function shrinkPhoto(asset: ImagePicker.ImagePickerAsset): Promise<ShrunkPhoto> {
  const processed = await processPhoto(asset, { base64: true });
  return processed.error === null && processed.data.base64
    ? { data: processed.data.base64, error: null }
    : { data: null, error: "process_failed" };
}

/** Sends one shrunk photo to scan-shelf in the current locale and mode. */
export function useScanShelf() {
  const locale = useActiveLocale();
  const { mocktailsOnly } = useMocktailsQuery();

  return useMutation<ShelfScanResult, Error, string>({
    mutationFn: (imageBase64) => scanShelf(supabase, { imageBase64, locale, mocktailsOnly }),
  });
}

/** Spec 0074 AC-6: one batch upsert of the checked ids, then a pantry refresh. */
export function useAddPantryItems() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, readonly string[]>({
    mutationFn: (ingredientIds) => addPantryItems(supabase, ingredientIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pantryQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: drinkIdeasQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: recommendationsQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix });
    },
  });
}
