"use client";

import { useTranslations } from "next-intl";
import { Text } from "@/components/text";
import { useUnlockIngredients } from "./use-unlock-ingredients";

// Spec 0070: "One more ingredient", the missing ingredients that each finish
// at least one recipe, ranked by how many.
export function UnlockIngredientsSection({ hasPantryItems }: { hasPantryItems: boolean }) {
  const t = useTranslations("pantry");
  const unlock = useUnlockIngredients({ enabled: hasPantryItems });
  const rows = unlock.data ?? [];

  // AC-1: no section at all for an empty pantry or no qualifiers.
  if (!hasPantryItems || rows.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-two" aria-labelledby="unlock-ingredients-heading">
      <Text variant="heading" as="h2" id="unlock-ingredients-heading">
        {t("unlockTitle")}
      </Text>
      <ul className="flex flex-col gap-one">
        {rows.map((row) => (
          <li
            key={row.ingredientId}
            className="flex items-center justify-between gap-two rounded-medium border border-border bg-surface px-three py-two"
          >
            <Text variant="body">{row.name}</Text>
            <Text variant="bodySmall" muted>
              {t("unlockCount", { count: row.unlockCount })}
            </Text>
          </li>
        ))}
      </ul>
    </section>
  );
}
