import { Toggle } from "radix-ui";
import type { ReactNode } from "react";

export interface ChipProps {
  children: ReactNode;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  disabled?: boolean;
  /** Replaces the visible text as the accessible name, e.g. "Unavailable offline". */
  ariaLabel?: string;
}

export function Chip({
  children,
  selected = false,
  onSelectedChange,
  disabled,
  ariaLabel,
}: ChipProps) {
  return (
    <Toggle.Root
      pressed={selected}
      onPressedChange={onSelectedChange}
      disabled={disabled}
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-full border border-border bg-surface-control px-three py-one text-label text-text transition-colors hover:bg-surface-selected data-[state=on]:bg-accent data-[state=on]:text-accent-text data-[state=on]:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {children}
    </Toggle.Root>
  );
}
