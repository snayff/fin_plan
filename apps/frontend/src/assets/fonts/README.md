# Self-hosted fonts

The three UI typefaces, served from the app's own origin instead of a third-party font CDN. `@font-face` rules are in `src/index.css`; the first-paint files are preloaded from `index.html`.

| File                                  | Family         | Weight axis | Preloaded |
| ------------------------------------- | -------------- | ----------- | --------- |
| `nunito-sans-latin-wght.woff2`        | Nunito Sans    | 400–600     | yes       |
| `outfit-latin-wght.woff2`             | Outfit         | 700–800     | yes       |
| `jetbrains-mono-latin-wght.woff2`     | JetBrains Mono | 400–600     | yes       |
| `nunito-sans-latin-wght-italic.woff2` | Nunito Sans    | 400–600     | no        |

Each file is the variable latin build from Fontsource (`@fontsource-variable/*` 5.3.1), cut down with fontTools:

- The weight axis is limited to the weights the old font request loaded, so text renders at the same weights as before. A weight outside the range is clamped by the browser (for example, `font-semibold` headings render at 700, as they did).
- Glyphs are limited to `U+0020-007E, U+00A0-00FF, U+0131, U+0152-0153, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+2212, U+2215, U+FFFD`, which is also each `@font-face`'s `unicode-range`. Anything else falls back to the system font.
- All OpenType layout features are kept (for example `tnum`).

To regenerate (fontTools and brotli installed):

```python
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools import subset
import io

font = instantiateVariableFont(TTFont("outfit-latin-wght-normal.woff2"), {"wght": (700, 800)})
buf = io.BytesIO(); font.flavor = None; font.save(buf); buf.seek(0); font = TTFont(buf)
opts = subset.Options(); opts.layout_features = ["*"]; opts.name_IDs = ["*"]; opts.flavor = "woff2"
s = subset.Subsetter(opts)
s.populate(unicodes=subset.parse_unicodes("U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FFFD"))
s.subset(font)
font.save("outfit-latin-wght.woff2")
```

All three families are licensed under the SIL Open Font License 1.1; see the `*-OFL.txt` files.
