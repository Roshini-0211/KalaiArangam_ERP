import * as React from "react";
import { cn } from "@/lib/cn";

const variants = {
  default: "bg-surface-overlay text-text-secondary",
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  danger:  "bg-danger/15 text-danger",
  info:    "bg-info/15 text-info",
  outline: "border border-border text-text-secondary bg-transparent",
  brand:    "bg-primary/10 text-primary",
  secondary: "bg-secondary/10 text-secondary",
} as const;

const sizes = {
  sm: "px-1.5 py-px   text-xs",
  md: "px-2   py-0.5  text-xs",
} as const;

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}

export function Badge({ variant = "default", size = "md", className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-medium rounded-[var(--radius-xs)]",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
