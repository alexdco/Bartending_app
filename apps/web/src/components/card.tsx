import type { HTMLAttributes, ReactNode } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  selected?: boolean;
  /** A featured card raised above the page (Drink of the day). */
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
      ? "bg-surface-elevated"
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
