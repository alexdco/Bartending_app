import { useCallback } from "react";
import { useRouter } from "expo-router";

/** Opens a recipe; spec 0097 AC-9: a mocktail version passes `mocktail=1`. */
export function useOpenRecipe() {
  const router = useRouter();
  return useCallback(
    (id: string, { mocktailVersion = false }: { readonly mocktailVersion?: boolean } = {}) =>
      router.push({
        pathname: "/recipe/[id]",
        params: mocktailVersion ? { id, mocktail: "1" } : { id },
      }),
    [router],
  );
}
