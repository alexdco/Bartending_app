import type { TFunction } from "i18next";
import type { BatchScope, DilutionHintMethod, DilutionLevel } from "@bartendingapp/shared";

// The batch control labels, in i18next (spec 0113 AC-13), shared by the
// recipe batch panel and the standalone batch calculator.

export const SCOPE_KEYS = {
  everything: "batch.scopeEverything",
  alcohol_only: "batch.scopeAlcoholOnly",
  except_citrus: "batch.scopeExceptCitrus",
  custom: "batch.scopeCustom",
} as const satisfies Record<BatchScope, string>;

export const METHOD_HINT_KEYS = {
  stir: "batch.methodHintStir",
  shake: "batch.methodHintShake",
  build: "batch.methodHintBuild",
  blend: "batch.methodHintBlend",
} as const satisfies Record<DilutionHintMethod, string>;

export function dilutionLabel(t: TFunction, level: DilutionLevel): string {
  if (level === "none") return t("batch.dilutionNone");
  if (level === "custom") return t("batch.dilutionCustom");
  return t("batch.percent", { value: Number(level) });
}
