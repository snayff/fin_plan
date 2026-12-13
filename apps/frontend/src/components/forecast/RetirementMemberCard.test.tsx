import { describe, it, expect } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { screen } from "@testing-library/react";
import { RetirementMemberCard } from "./RetirementMemberCard";
import type { RetirementMemberProjection } from "@finplan/shared";

const aliceWithRetirement: RetirementMemberProjection = {
  memberId: "user-1",
  memberName: "Alice",
  retirementYear: 2027,
  series: [
    { year: 2026, pension: 30000, savings: 10000, stocksAndShares: 5000 },
    { year: 2027, pension: 32000, savings: 10800, stocksAndShares: 5400 },
    { year: 2028, pension: 34000, savings: 11600, stocksAndShares: 5800 },
  ],
};

const bobNoRetirement: RetirementMemberProjection = {
  memberId: "user-2",
  memberName: "Bob",
  retirementYear: null,
  series: [{ year: 2026, pension: 0, savings: 10000, stocksAndShares: 5000 }],
};

const renderCard = (member: RetirementMemberProjection) =>
  renderWithProviders(<RetirementMemberCard member={member} horizonEndYear={2028} />, {
    initialEntries: ["/forecast"],
  });

describe("RetirementMemberCard", () => {
  it("renders the member name, breakdown labels and in-horizon 'At retirement (YYYY)'", () => {
    renderCard(aliceWithRetirement);
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.getByText(/at retirement \(2027\)/i)).toBeTruthy();
    expect(screen.getByText(/pension/i)).toBeTruthy();
    expect(screen.getByText(/savings/i)).toBeTruthy();
    expect(screen.getByText(/s&s/i)).toBeTruthy();
  });

  it("uses horizon end year when retirement is beyond horizon", () => {
    renderCard({ ...aliceWithRetirement, retirementYear: 2060 });
    expect(screen.getByText(/at 2028/i)).toBeTruthy();
  });

  it("shows Settings link when retirementYear is null", () => {
    renderCard(bobNoRetirement);
    expect(screen.getByText(/set bob's retirement year/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /settings/i })).toBeTruthy();
  });
});
