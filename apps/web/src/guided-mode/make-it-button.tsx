"use client";

import { useTranslations } from "next-intl";
import { guidedQuery, type ConvertibleUnit } from "@bartendingapp/shared";
import { LinkButton } from "@/components/link-button";

export interface MakeItButtonProps {
  /** The recipe's canonical slug path. */
  readonly slugPath: string;
  /** The page's single serving toggle unit, at render (and so at tap) time. */
  readonly unit: ConvertibleUnit;
  /** The batch panel's valid servings, or null when it holds none. */
  readonly servings: number | null;
}

/**
 * "Make it step by step" (spec 0103 AC-1): opens guided mode carrying what
 * the page shows, directly above the ingredient list. Never printed.
 */
export function MakeItButton({ slugPath, unit, servings }: MakeItButtonProps) {
  const t = useTranslations("guidedMode");
  return (
    <LinkButton
      href={{ pathname: `/recipes/${slugPath}/make`, query: guidedQuery({ unit, servings }) }}
      className="min-h-12 w-full self-start text-body sm:w-auto print:hidden"
    >
      {t("makeItButton")}
    </LinkButton>
  );
}
