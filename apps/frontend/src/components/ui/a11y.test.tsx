import { describe, it } from "bun:test";
import type { ReactNode } from "react";
import { renderWithProviders } from "@/test/helpers/render";
import { expectNoA11yViolations } from "@/test/helpers/axe";
import { Button } from "./button";
import { Input } from "./input";
import Modal from "./Modal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

// `portal`: Radix Dialog renders the dialog role and title into document.body,
// outside the container, so axe runs on the whole body. Radix Select's portal
// only opens on interaction, so axe runs on the closed trigger — the surface
// that matters for keyboard/screen-reader entry.
const cases: [string, ReactNode, boolean][] = [
  ["Button", <Button key="b">Save</Button>, false],
  [
    "Input (labelled)",
    <label key="i" htmlFor="email-input">
      Email
      <Input id="email-input" type="email" placeholder="you@example.com" />
    </label>,
    false,
  ],
  [
    "Select (closed)",
    <Select key="s">
      <SelectTrigger aria-label="Choose option">
        <SelectValue placeholder="Select..." />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="option-1">Option 1</SelectItem>
        <SelectItem value="option-2">Option 2</SelectItem>
      </SelectContent>
    </Select>,
    false,
  ],
  [
    "Modal (open)",
    <Modal key="m" isOpen onClose={() => {}} title="Confirm action">
      <p>Are you sure you want to proceed?</p>
    </Modal>,
    true,
  ],
];

describe("ui primitives a11y", () => {
  it.each(cases)("%s has no serious or critical a11y violations", async (_name, ui, portal) => {
    const { container } = renderWithProviders(ui);
    await expectNoA11yViolations(portal ? document.body : container);
  });
});
