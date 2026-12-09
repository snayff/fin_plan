import { useLayoutEffect, useRef, useState } from "react";

/**
 * The browser's computed value of a CSS property on the referenced element,
 * read after layout. The showcase reports sizes and colours this way, so it
 * shows what the tokens resolve to rather than a typed copy of them.
 */
export function useComputedStyle<T extends HTMLElement>(property: string) {
  const ref = useRef<T>(null);
  const [value, setValue] = useState("");
  useLayoutEffect(() => {
    if (ref.current) setValue(getComputedStyle(ref.current).getPropertyValue(property).trim());
  }, [property]);
  return [ref, value] as const;
}

/** `rgb(r, g, b)` → `#rrggbb`; translucent colours get their alpha as a %. */
export function cssColourToHex(value: string): string {
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(
    value
  );
  if (!m) return value;
  const hex = [m[1], m[2], m[3]]
    .map((c) => Math.round(Number(c)).toString(16).padStart(2, "0"))
    .join("");
  const alpha = m[4] === undefined ? 1 : Number(m[4]);
  return alpha < 1 ? `#${hex} · ${Math.round(alpha * 100)}%` : `#${hex}`;
}

/**
 * A colour token from src/index.css as a CSS colour, at its design default
 * alpha when it has one (a sibling `--<token>-alpha`), as Tailwind applies it.
 */
export function tokenCss(token: string): string {
  const alpha = getComputedStyle(document.documentElement)
    .getPropertyValue(`--${token}-alpha`)
    .trim();
  return alpha === "" ? `hsl(var(--${token}))` : `hsl(var(--${token}) / var(--${token}-alpha))`;
}
