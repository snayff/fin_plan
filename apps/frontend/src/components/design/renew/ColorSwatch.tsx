import { useMemo } from "react";
import { cssColourToHex, tokenCss, useComputedStyle } from "./computedStyle";

interface ColorSwatchProps {
  label: string;
  /** Any CSS colour: a token reference such as `TIERS.income.color`. */
  color: string;
  note?: string;
}

/** A swatch painted with `color`; the hex shown is what the browser resolved it to. */
export function ColorSwatch({ label, color, note }: ColorSwatchProps) {
  const [ref, computed] = useComputedStyle<HTMLDivElement>("background-color");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div
        ref={ref}
        className="h-10 rounded-md border border-border"
        style={{ backgroundColor: color }}
      />
      <p className="truncate text-xs font-medium text-foreground">{label}</p>
      <p className="font-numeric text-3xs text-text-tertiary">{cssColourToHex(computed)}</p>
      {note && <p className="text-3xs text-text-tertiary">{note}</p>}
    </div>
  );
}

/** A swatch for a colour token in src/index.css, named without the leading `--`. */
export function TokenSwatch({ token, note }: { token: string; note?: string }) {
  const color = useMemo(() => tokenCss(token), [token]);
  return <ColorSwatch label={`--${token}`} color={color} note={note} />;
}
