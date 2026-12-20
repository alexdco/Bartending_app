import type { HTMLAttributes, ReactNode } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  selected?: boolean;
  /** A featured card on a dark panel in both themes (Drink of the day). */
  elevated?: boolean;
}

export function Card({
  children,
  selected = false,
  elevated = false,
  className = "",
  ...rest
}: CardProps) {
  const background = selected
    ? "bg-surface-selected"
    : elevated
      ? "surface-inverse bg-surface-feature"
      : "bg-surface";
  return (
    <div
      className={`${background} rounded-large border border-border-subtle p-four ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
