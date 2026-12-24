import { useTranslation } from "react-i18next";
import {
  isCountedUnit,
  type SubstituteAmount,
  type SubstituteRatioPhrase,
} from "@bartendingapp/shared";

/**
 * Turns a swap's adjusted amount into display text, shared by the Quick
 * Build 86'd banner (spec 0065) and the mocktail version (spec 0076), so a
 * swap reads the same everywhere. Matches web's use-substitute-amount-text.ts.
 */
export function useSubstituteAmountText() {
  const { t } = useTranslation();

  const ratioPhraseText = (phrase: SubstituteRatioPhrase): string =>
    phrase.approximate
      ? t(`substitutes.ratioApprox.${phrase.key}`)
      : t(`substitutes.ratio.${phrase.key}`);

  const amountText = (amount: SubstituteAmount): string | null => {
    switch (amount.kind) {
      case "none":
        return null;
      case "ratio_phrase":
        return ratioPhraseText(amount);
      case "amount":
        // Parts read "pt", as Quick Build's own lines do on mobile.
        if (amount.unit === "part") {
          return `${amount.text} pt`;
        }
        if (amount.unit === "each") {
          return amount.text;
        }
        // Counted units, garnish included, reuse batch's plural word strings
        // (spec 0054, spec 0092 AC-9).
        if (isCountedUnit(amount.unit)) {
          return t(`batch.${amount.unit}`, { count: amount.count, value: amount.text });
        }
        return `${amount.text} ${amount.unit}`;
    }
  };

  return { amountText, ratioPhraseText };
}
