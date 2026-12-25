"use client";

import { useId, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  buildStrengthInfoOpenedEvent,
  DEFAULT_PART_SIZE,
  estimateStrength,
  formatNumber,
  formatStrength,
  strengthInfo,
  type Locale,
  type RecipeDetail,
  type StrengthWords,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Text } from "@/components/text";
import { useRecipeVersionSelection } from "@/recipe-versions/recipe-version-context";
import { useMocktail } from "./mocktail-context";

export interface StrengthLineProps {
  // Spec 0083 AC-9: the standalone version view passes its own lines here.
  recipe: Pick<RecipeDetail, "id" | "ingredients" | "method" | "credit">;
}

/**
 * The recipe header's strength estimate and its info panel (spec 0078 AC-1,
 * AC-4 to AC-6, AC-8). Catalog and admin recipes only, hidden while the
 * mocktail view is on. The estimate, every rounding, and which notes the
 * panel shows come from the shared estimator. The header keys this by recipe
 * id, so the panel closes again when the recipe changes.
 */
export function StrengthLine({ recipe }: StrengthLineProps) {
  const locale = useLocale() as Locale;
  const t = useTranslations("recipe.strength");
  const mocktail = useMocktail();
  // Spec 0083 AC-7: a selected version's lines; it never prints (AC-19).
  const versionLines = useRecipeVersionSelection()?.selectedLines ?? null;
  const lines = versionLines ?? recipe.ingredients;
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const estimate = useMemo(
    () => estimateStrength(lines, recipe.method, locale),
    [lines, recipe.method, locale],
  );
  const words = useMemo<StrengthWords>(
    () => ({
      under: (value) => t("under", { value }),
      range: (low, high) => t("range", { low, high }),
      percent: (value) => t("percent", { value }),
    }),
    [t],
  );

  if (recipe.credit !== null || mocktail?.enabled === true || estimate.state === "none") {
    return null;
  }

  const display = formatStrength(estimate, locale, words);
  const info = strengthInfo(estimate, recipe.method);
  const figures = {
    drinks: display.drinks ?? "",
    grams: display.grams ?? "",
    count: display.drinksPluralValue,
  };
  const insufficient = estimate.state === "insufficient";
  // Spec 0096 AC-11: no fixed amount renders like insufficient (muted, same place, no print).
  const noEstimate = estimate.state === "noEstimate";
  const muted = insufficient || noEstimate;

  return (
    <>
      {/* AC-8: the insufficient and noEstimate lines do not print; full and drinksOnly print as shown. */}
      <div className={`flex items-center gap-one ${muted || versionLines ? "print:hidden" : ""}`}>
        <Text variant="bodySmall" muted={muted}>
          <span className="sr-only">{t("label")}: </span>
          {estimate.state === "full" && t("full", { ...figures, abv: display.abv ?? "" })}
          {estimate.state === "drinksOnly" &&
            `${t("drinksOnly", figures)} · ${t(info.noAbvReason === "blend" ? "blendNote" : "topUpNote")}`}
          {insufficient && t("insufficient")}
          {noEstimate && t("noEstimate")}
        </Text>
        <button
          type="button"
          aria-label={t("infoLabel")}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            if (!open) {
              // AC-12: only opening sends the event, never closing.
              const event = buildStrengthInfoOpenedEvent({
                recipeId: recipe.id,
                state: estimate.state,
                platform: "web",
              });
              if (event) track(event.name, event.properties);
            }
            setOpen(!open);
          }}
          className="inline-flex size-six shrink-0 items-center justify-center rounded-full text-label text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus print:hidden"
        >
          <span aria-hidden="true">ⓘ</span>
        </button>
      </div>
      {open && (
        <div
          id={panelId}
          className="flex basis-full flex-col gap-one rounded-medium border border-border p-three print:hidden"
        >
          {muted ? (
            <Text variant="bodySmall">{t(noEstimate ? "noEstimateInfo" : "insufficientInfo")}</Text>
          ) : (
            <>
              <Text variant="bodySmall">{t("infoEstimate")}</Text>
              {info.noAbvReason && (
                <Text variant="bodySmall">
                  {t(info.noAbvReason === "blend" ? "noAbvBlend" : "noAbvTopUp")}
                </Text>
              )}
              <ul className="flex list-disc flex-col gap-half pl-four">
                <li>
                  <Text variant="bodySmall" as="span">
                    {info.dilution === "none"
                      ? t("dilutionNone")
                      : t(info.dilution === "shake" ? "dilutionShake" : "dilutionStir", {
                          percent: words.percent(formatNumber(estimate.dilutionPercent, locale, 0)),
                        })}
                  </Text>
                </li>
                <li>
                  <Text variant="bodySmall" as="span">
                    {t("standardDrink", {
                      grams: formatNumber(estimate.gramsPerDrink, locale, 0),
                    })}
                  </Text>
                </li>
                {info.showPartSize && (
                  <li>
                    <Text variant="bodySmall" as="span">
                      {t("partSize", { ml: formatNumber(DEFAULT_PART_SIZE.ml, locale, 0) })}
                    </Text>
                  </li>
                )}
              </ul>
            </>
          )}
        </div>
      )}
    </>
  );
}
