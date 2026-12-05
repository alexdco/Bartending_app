"use client";

import { useRef, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { useRecipeVersionSelection } from "./recipe-version-context";

/**
 * Spec 0083 AC-6, AC-23: "Original" then each version, oldest first, as a
 * labelled tab list. Nothing shows while loading or with no versions; a
 * failed load shows a quiet message with Retry in its place.
 */
export function VersionSwitcher({ recipeName }: { recipeName: string }) {
  const t = useTranslations("recipeVersion");
  const state = useRecipeVersionSelection();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  if (!state || state.status === "loading") {
    return null;
  }
  if (state.status === "error") {
    return (
      <div className="flex items-center gap-two print:hidden">
        <Text variant="bodySmall" muted>
          {t("loadError")}
        </Text>
        <Button variant="secondary" onClick={state.retry}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  if (state.versions.length === 0) {
    return null;
  }

  const options = [
    { id: null, label: t("original") },
    ...state.versions.map((version) => ({ id: version.id, label: version.name })),
  ];
  const selectedId = state.selected?.id ?? null;
  const selectedIndex = options.findIndex((option) => option.id === selectedId);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = options.length - 1;
    const next =
      event.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) {
      return;
    }
    event.preventDefault();
    const option = options[next];
    if (option) {
      state.select(option.id);
      tabs.current[next]?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label={t("switcherLabel", { recipe: recipeName })}
      className="flex flex-wrap gap-one print:hidden"
    >
      {options.map((option, index) => {
        const selected = index === selectedIndex;
        return (
          <button
            key={option.id ?? "original"}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => state.select(option.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`max-w-full truncate rounded-full border px-three py-one text-label transition-colors ${
              selected
                ? "border-transparent bg-accent text-accent-text"
                : "border-border bg-surface text-text"
            }`}
          >
            {/* Plain text only (AC-3). */}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
