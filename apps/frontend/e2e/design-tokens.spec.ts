import { test, expect } from "@playwright/test";

/**
 * Colour tokens must compose with Tailwind opacity modifiers in the browser.
 *
 * If a token carries a baked-in alpha, `border-foreground/10` compiles to a valid-looking
 * rule (`hsl(var(--foreground) / 0.1)`) that resolves to invalid CSS at runtime, so the
 * browser drops it and the border falls back to `currentColor`. Unit tests guard the token
 * source; this asserts the computed result on a real element.
 */
test("border-foreground/10 renders a 10% border, not currentColor", async ({ page }) => {
  await page.goto("/login");
  const card = page.locator(".border-foreground\\/10").first();
  await expect(card).toBeVisible();

  const { border, text } = await card.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { border: cs.borderTopColor, text: cs.color };
  });

  expect(border).not.toBe(text);
  const alpha = Number(
    border
      .match(/\/\s*([\d.]+)\)|,\s*([\d.]+)\)$/)
      ?.slice(1)
      .find(Boolean)
  );
  expect(alpha).toBeCloseTo(0.1, 2);
});
