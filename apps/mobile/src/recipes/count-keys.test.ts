import { describe, expect, it } from "vitest";
import { COUNTED_UNITS, requiredPluralForms, type Locale } from "@bartendingapp/shared";

import en from "../i18n/locales/en.json";
import es from "../i18n/locales/es.json";
import fr from "../i18n/locales/fr.json";
import pt from "../i18n/locales/pt.json";
import ru from "../i18n/locales/ru.json";
import hi from "../i18n/locales/hi.json";
import ja from "../i18n/locales/ja.json";
import ko from "../i18n/locales/ko.json";
import zh from "../i18n/locales/zh.json";

// Spec 0092 AC-8: the batch panel, party plan, shopping list, and swap text
// read `batch.<unit>` with a plural suffix for every counted unit but "each",
// so every locale needs each unit in every plural form it reaches.

const batches: Record<Locale, Readonly<Record<string, string>>> = {
  en: en.batch,
  es: es.batch,
  pt: pt.batch,
  fr: fr.batch,
  ru: ru.batch,
  hi: hi.batch,
  ja: ja.batch,
  ko: ko.batch,
  zh: zh.batch,
};

const wordUnits = COUNTED_UNITS.filter((unit) => unit !== "each");

describe("count keys (spec 0092 AC-8)", () => {
  it.each(Object.keys(batches) as Locale[])(
    "%s has every counted unit's plural forms",
    (locale) => {
      const batch = batches[locale];
      const missing = wordUnits.flatMap((unit) =>
        requiredPluralForms(locale, "cardinal")
          .map((form) => `${unit}_${form}`)
          .filter((key) => typeof batch[key] !== "string"),
      );
      expect(missing).toEqual([]);
    },
  );
});
