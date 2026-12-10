import type { RetirementMemberProjection } from "@finplan/shared";
import { RetirementMemberCard } from "./RetirementMemberCard";
import { cn } from "@/lib/utils";

interface RetirementSummaryProps {
  members: RetirementMemberProjection[];
  horizonEndYear: number;
}

const GRID_COLS: Record<number, string> = {
  1: "lg:grid-cols-1",
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
};

// A household always has at least one member, so there is always a card to show.
export function RetirementSummary({ members, horizonEndYear }: RetirementSummaryProps) {
  const cols = GRID_COLS[Math.min(members.length, 4)] ?? GRID_COLS[4]!;

  return (
    <div className="flex flex-col gap-3">
      <span className="label-chart">Retirement</span>
      <div className={cn("grid grid-cols-1 md:grid-cols-2 gap-4", cols)}>
        {members.map((member) => (
          <RetirementMemberCard
            key={member.memberId}
            member={member}
            horizonEndYear={horizonEndYear}
          />
        ))}
      </div>
    </div>
  );
}
