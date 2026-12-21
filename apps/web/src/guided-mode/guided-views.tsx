"use client";

import { useId, type ReactNode, type Ref } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CONVERTIBLE_UNITS,
  unitLabel,
  type ConvertibleUnit,
  type GuidedChecklistRow,
  type GuidedStep,
  type Locale,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";

// The three kinds of guided screen (spec 0103 AC-4, AC-6, AC-13). Each one
// puts its heading first and takes a ref to it, so the screen can move focus
// there whenever the step changes (AC-18).

/** The large type every guided heading uses for its main text (AC-6). */
const STEP_TEXT_CLASS = "block font-display text-display leading-display font-semibold text-text";

export interface GuidedChecklistProps {
  readonly rows: readonly GuidedChecklistRow[];
  readonly checked: ReadonlySet<string>;
  readonly onToggle: (key: string) => void;
  readonly servings: number;
  readonly unit: ConvertibleUnit;
  readonly onUnitChange: (unit: ConvertibleUnit) => void;
  readonly showUnitToggle: boolean;
  /** "This recipe changed, so we started over" (AC-12), or null. */
  readonly notice: string | null;
  /** The mocktail label at the top (AC-14), or null. */
  readonly banner: ReactNode;
  readonly ref?: Ref<HTMLHeadingElement>;
}

/** "Get ready" (AC-4): every row is an optional checkbox, with a counter and a unit toggle. */
export function GuidedChecklist({
  rows,
  checked,
  onToggle,
  servings,
  unit,
  onUnitChange,
  showUnitToggle,
  notice,
  banner,
  ref: headingRef,
}: GuidedChecklistProps) {
  const t = useTranslations("guidedMode");
  const tMocktail = useTranslations("mocktail");
  const locale = useLocale() as Locale;
  const idPrefix = useId();
  const checkedCount = rows.filter((row) => checked.has(row.key)).length;

  return (
    <div className="flex flex-col gap-four">
      <h1 ref={headingRef} tabIndex={-1} className="flex flex-col gap-one outline-none">
        <span className={STEP_TEXT_CLASS}>{t("getReady")}</span>
        {servings > 1 && (
          <span className="text-body leading-body text-text-muted">
            {t("scaledFor", { count: servings })}
          </span>
        )}
      </h1>

      {notice && (
        <Text
          variant="body"
          role="status"
          className="rounded-medium bg-surface-selected px-three py-two text-text"
        >
          {notice}
        </Text>
      )}

      {banner}

      {showUnitToggle && (
        <div className="flex gap-one" role="group" aria-label={t("unit")}>
          {CONVERTIBLE_UNITS.map((candidate) => (
            <Chip
              key={candidate}
              selected={unit === candidate}
              onSelectedChange={() => onUnitChange(candidate)}
            >
              {unitLabel(candidate, locale)}
            </Chip>
          ))}
        </div>
      )}

      <ul className="flex flex-col gap-two">
        {rows.map((row) => {
          const id = `${idPrefix}-${row.key}`;
          const label =
            row.kind === "glass"
              ? t("glassRow", { glass: row.label })
              : row.displayAmount
                ? `${row.displayAmount} ${row.label}`
                : row.label;
          return (
            <li key={row.key}>
              <label
                htmlFor={id}
                className="flex min-h-12 cursor-pointer items-center gap-three rounded-medium border border-border-subtle bg-surface px-three py-two hover:border-border-hover has-checked:bg-surface-selected"
              >
                <input
                  id={id}
                  type="checkbox"
                  checked={checked.has(row.key)}
                  onChange={() => onToggle(row.key)}
                  className="size-6 shrink-0 accent-(--color-accent)"
                />
                <span className="flex flex-col">
                  <span className="text-subheading leading-subheading text-text wrap-break-word">
                    {label}
                  </span>
                  {row.mocktailNote && (
                    <span className="text-body leading-body text-text-muted">
                      {row.mocktailNote === "no_swap"
                        ? tMocktail("noGoodSwap")
                        : tMocktail("notCheckedYet")}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <Text variant="body" muted aria-live="polite">
        {t("readyCount", { checked: checkedCount, total: rows.length })}
      </Text>
    </div>
  );
}

export interface GuidedStepViewProps {
  readonly step: GuidedStep;
  readonly total: number;
  readonly showChecklistHint: boolean;
  /** The timer, on the step that has one (AC-10). */
  readonly children?: ReactNode;
  readonly ref?: Ref<HTMLHeadingElement>;
}

/**
 * One step (AC-6): the heading holds "Step n of total" and the step text,
 * so a screen reader reads it once when focus lands there (AC-18).
 */
export function GuidedStepView({
  step,
  total,
  showChecklistHint,
  children,
  ref: headingRef,
}: GuidedStepViewProps) {
  const t = useTranslations("guidedMode");
  return (
    <div className="flex flex-col gap-four">
      <h1 ref={headingRef} tabIndex={-1} className="flex flex-col gap-three outline-none">
        <span className="text-label leading-label font-medium text-text-muted">
          {t("stepOf", { step: step.index, total })}
        </span>
        <span className={`${STEP_TEXT_CLASS} wrap-break-word`}>{step.text}</span>
      </h1>
      {showChecklistHint && (
        <Text variant="body" muted>
          {t("checklistHint")}
        </Text>
      )}
      {children}
    </div>
  );
}

export type GuidedLogState =
  | { readonly kind: "idle" }
  | { readonly kind: "logging" }
  | { readonly kind: "logged" }
  | { readonly kind: "failed"; readonly message: string };

export interface GuidedFinishProps {
  readonly drinkName: string;
  /** Null hides Log it (a submission, or a version with no visible original). */
  readonly log: {
    readonly state: GuidedLogState;
    readonly ready: boolean;
    readonly onLog: () => void;
  } | null;
  readonly backLabel: string;
  readonly onBack: () => void;
  readonly onStartOver: () => void;
  readonly ref?: Ref<HTMLHeadingElement>;
}

/** "Ready to serve" (AC-13), with Log it, the way back, and Start over. */
export function GuidedFinish({
  drinkName,
  log,
  backLabel,
  onBack,
  onStartOver,
  ref: headingRef,
}: GuidedFinishProps) {
  const t = useTranslations("guidedMode");
  const logged = log?.state.kind === "logged";
  return (
    <div className="flex flex-col gap-four">
      <h1 ref={headingRef} tabIndex={-1} className="flex flex-col gap-one outline-none">
        <span className={STEP_TEXT_CLASS}>{t("readyToServe")}</span>
        <span className="font-display text-heading leading-heading text-text">{drinkName}</span>
      </h1>
      {log && (
        <div className="flex flex-col gap-two">
          <Button
            onClick={log.onLog}
            disabled={logged || log.state.kind === "logging" || !log.ready}
            className="min-h-12 self-start text-body"
          >
            {logged ? t("logged", { drink: drinkName }) : t("logIt")}
          </Button>
          {log.state.kind === "failed" && (
            <Text variant="bodySmall" role="alert" className="text-danger">
              {log.state.message}
            </Text>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-two">
        <Button variant="secondary" onClick={onBack} className="min-h-12">
          {backLabel}
        </Button>
        <Button variant="secondary" onClick={onStartOver} className="min-h-12">
          {t("startOver")}
        </Button>
      </div>
    </div>
  );
}
