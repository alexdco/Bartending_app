import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: "primary" | "secondary";
  /** React 19 passes ref as a prop; it reaches the button through `rest`. */
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ children, variant = "primary", className = "", ...rest }: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-two rounded-medium px-four py-two text-label font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
  const variants = {
    primary: "bg-accent text-accent-text hover:bg-accent-hover",
    secondary: "bg-surface-control text-text border border-border hover:bg-surface-selected",
  };

  return (
    <button className={`${base} ${variants[variant]} ${className}`} {...rest}>
      {children}
    </button>
  );
}
