import * as React from "react";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "destructive" | "outline" | "ghost";
  size?: "default" | "sm" | "lg" | "icon";
  /**
   * Render the single child (a router `<Link>` or an `<a>`) with the button's
   * look instead of a `<button>` — for actions that navigate.
   */
  asChild?: boolean;
}

// Disabled is a muted look of its own, not a faded copy: the fill drops to a
// raised neutral and the text to a quiet grey, so a disabled primary loses its
// ember entirely instead of glowing at half strength.
const variants = {
  default: "bg-ember-500 text-zinc-950 hover:bg-ember-400 disabled:bg-zinc-800 disabled:text-zinc-500",
  destructive: "bg-red-900 text-zinc-100 hover:bg-red-800 disabled:bg-zinc-800 disabled:text-zinc-500",
  outline: "border border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 disabled:border-zinc-800 disabled:text-zinc-600",
  ghost: "bg-transparent hover:bg-zinc-800 disabled:text-zinc-600",
};

const sizes = {
  default: "h-9 px-4 py-2",
  sm: "h-8 px-3",
  lg: "h-10 px-6",
  icon: "h-9 w-9",
};

/** The button classes, for the rare element that can't go through <Button asChild>. */
export function buttonClass({
  variant = "default",
  size = "default",
  className,
}: Pick<ButtonProps, "variant" | "size" | "className"> = {}) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-md text-body font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] active:scale-[0.96] motion-reduce:active:scale-100 disabled:pointer-events-none cursor-pointer focus-ring",
    variants[variant],
    sizes[size],
    className,
  );
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, ...props }, ref) => {
    const Comp = asChild ? Slot.Root : "button";
    return <Comp ref={ref} className={buttonClass({ variant, size, className })} {...props} />;
  },
);
Button.displayName = "Button";
