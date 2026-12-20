import { ToggleGroup } from "radix-ui";
import { Link } from "@/i18n/navigation";

export interface SegmentedControlOption<Value extends string> {
  value: Value;
  label: string;
  /**
   * Shown as a link to this page instead of a selectable option, for an
   * option the user cannot pick yet (For you without a taste profile).
   */
  href?: string;
}

export interface SegmentedControlProps<Value extends string> {
  /** Accessible name of the radio group. */
  label: string;
  options: readonly SegmentedControlOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
}

const ITEM_CLASS =
  "inline-flex min-h-11 items-center rounded-full px-three text-label text-text transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * A two or three way choice where exactly one option is always selected
 * (spec 0061 AC-1, AC-12). Radix ToggleGroup in single mode renders a
 * radiogroup of radios with aria-checked and arrow key navigation. Options
 * with an `href` render as plain links beside the radios.
 */
export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onValueChange,
}: SegmentedControlProps<Value>) {
  return (
    <div className="inline-flex w-fit items-center rounded-full border border-border bg-surface-control p-half">
      <ToggleGroup.Root
        type="single"
        aria-label={label}
        value={value}
        onValueChange={(next) => {
          // Radix emits "" when the selected item is pressed again; keep it selected.
          const option = options.find((candidate) => candidate.value === next);
          if (option && option.href === undefined && option.value !== value) {
            onValueChange(option.value);
          }
        }}
        className="inline-flex"
      >
        {options
          .filter((option) => option.href === undefined)
          .map((option) => (
            <ToggleGroup.Item
              key={option.value}
              value={option.value}
              className={`${ITEM_CLASS} data-[state=on]:bg-accent data-[state=on]:text-accent-text`}
            >
              {option.label}
            </ToggleGroup.Item>
          ))}
      </ToggleGroup.Root>
      {options
        .filter((option) => option.href !== undefined)
        .map((option) => (
          <Link
            key={option.value}
            href={option.href ?? "/"}
            className={`${ITEM_CLASS} hover:bg-surface-selected`}
          >
            {option.label}
          </Link>
        ))}
    </div>
  );
}
