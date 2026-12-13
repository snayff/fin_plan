import { describe, it, expect } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { ActionBadge } from "./ActionBadge";

describe("ActionBadge", () => {
  it.each([
    ["CREATE_INCOME_SOURCE", /created/i],
    ["UPDATE_INCOME_SOURCE", /updated/i],
    ["DELETE_INCOME_SOURCE", /deleted/i],
    ["INVITE_MEMBER", /invited/i],
  ])("renders the %s badge with the correct label", (action, label) => {
    renderWithProviders(<ActionBadge action={action} />);
    expect(screen.getByText(label)).toBeTruthy();
  });
});
