import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's built-in font sizes; any other `text-*`
// it files under text colour. Without this, cn("text-row text-zinc-400") would
// silently drop the size. Keep the list in step with the scale in global.css.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["meta", "label", "row", "body", "title", "headline"],
      container: ["content", "form"],
      spacing: ["gutter", "row"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
