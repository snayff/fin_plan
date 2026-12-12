import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge only knows Tailwind's default scales. Our custom type-scale
 * and size tokens (tailwind.config.js) must be registered here, or a later
 * colour class such as `text-tier-income` would be treated as conflicting with
 * `text-ui` and silently drop the font size. Keep in step with the config;
 * `utils.test.ts` checks every token.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["4xs", "3xs", "2xs", "connector", "ui", "ui-lg", "hero"],
      spacing: ["dot", "indent", "panel"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
