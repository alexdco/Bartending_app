"use client";

import { useTranslations } from "next-intl";
import type { SubstituteAmount, SubstituteRatioPhrase } from "@bartendingapp/shared";

// Counted units read with batch's plural word strings (spec 0054); other
// units show their token, as Quick Build already does for oz and ml.
const COUNT_KEYS = {
  dash: "countDash",
  splash: "countSplash",
  drop: "countDrop",
} as const;

/**
 * Turns a swap's adjusted amount into display text, shared by the Quick
 * Build 86'd banner (spec 0065) and the mocktail version (spec 0076), so a
 * swap reads the same everywhere.
 */
export function useSubstituteAmountText() {
  const t = useTranslations("substitutes");
  const tService = useTranslations("service");
  const tBatch = useTranslations("batch");

  const ratioPhraseText = (phrase: SubstituteRatioPhrase): string =>
    phrase.approximate ? t(`ratioApprox.${phrase.key}`) : t(`ratio.${phrase.key}`);

  const amountText = (amount: SubstituteAmount): string | null => {
    switch (amount.kind) {
      case "none":
        return null;
      case "ratio_phrase":
        return ratioPhraseText(amount);
      case "amount":
        if (amount.unit === "part") {
          return tService("partsAmount", { parts: amount.text });
        }
        if (amount.unit === "each") {
          return amount.text;
        }
        if (amount.unit === "dash" || amount.unit === "splash" || amount.unit === "drop") {
          return tBatch(COUNT_KEYS[amount.unit], { count: amount.count, value: amount.text });
        }
        return `${amount.text} ${amount.unit}`;
    }
  };

  return { amountText, ratioPhraseText };
}
