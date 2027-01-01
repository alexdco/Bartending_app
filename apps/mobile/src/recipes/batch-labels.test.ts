import { createInstance } from "i18next";
import { describe, expect, it } from "vitest";
import { BATCH_SCOPES, DILUTION_LEVELS } from "@bartendingapp/shared";

import en from "@/i18n/locales/en.json";
import fr from "@/i18n/locales/fr.json";
import ru from "@/i18n/locales/ru.json";
import { dilutionLabel, METHOD_HINT_KEYS, SCOPE_KEYS } from "./batch-labels";

// covers: spec 0113 AC-13 on mobile. The batch control labels that used to be
// hardcoded English now come from i18next, with each locale's percent spacing.

const instance = createInstance();
await instance.init({
  resources: { en: { translation: en }, fr: { translation: fr }, ru: { translation: ru } },
  lng: "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});
const tFor = (locale: "en" | "fr" | "ru") => instance.getFixedT(locale);

describe("dilutionLabel (spec 0113 AC-13)", () => {
  it("labels every dilution level in English", () => {
    const t = tFor("en");

    expect(DILUTION_LEVELS.map((level) => dilutionLabel(t, level))).toEqual([
      "None",
      "15%",
      "20%",
      "25%",
      "Custom",
    ]);
  });

  it("uses the French narrow no break space before the percent sign", () => {
    expect(dilutionLabel(tFor("fr"), "20")).toBe("20\u202F%");
  });

  it("writes the Russian percent with no space", () => {
    expect(dilutionLabel(tFor("ru"), "15")).toBe("15%");
  });
});

describe("SCOPE_KEYS and METHOD_HINT_KEYS (spec 0113 AC-13)", () => {
  it("has a real string for every scope in every shipped locale", () => {
    for (const locale of ["en", "fr", "ru"] as const) {
      const t = tFor(locale);
      for (const scope of BATCH_SCOPES) {
        const label = t(SCOPE_KEYS[scope]);
        expect(label, `${locale} ${scope}`).not.toBe(SCOPE_KEYS[scope]);
        expect(label.length).toBeGreaterThan(0);
      }
    }
  });

  it("reads the English scope labels the recipe panel showed before the move", () => {
    const t = tFor("en");

    expect(BATCH_SCOPES.map((scope) => t(SCOPE_KEYS[scope]))).toEqual([
      "Everything",
      "Alcohol only",
      "Everything except citrus",
      "Custom selection",
    ]);
  });

  it("has a method hint string for every method with a default", () => {
    const t = tFor("fr");
    for (const key of Object.values(METHOD_HINT_KEYS)) {
      expect(t(key)).not.toBe(key);
    }
  });
});
