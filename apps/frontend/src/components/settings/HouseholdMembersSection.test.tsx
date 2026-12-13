import { describe, it, expect, mock } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";

let currentRole: "owner" | "admin" | "member" = "admin";

function useAuthStoreMock(selector: (state: unknown) => unknown) {
  return selector({ user: { id: "me", activeHouseholdId: "h1" } });
}
useAuthStoreMock.setState = () => {};
mock.module("@/stores/authStore", () => ({ useAuthStore: useAuthStoreMock }));

const idleMutation = () => ({ mutate: mock(() => {}), isPending: false });

mock.module("@/hooks/useSettings", () => ({
  useHouseholdDetails: () => ({
    data: {
      memberProfiles: [{ id: "m1", userId: "me", role: currentRole, name: "Me" }],
      invites: [],
    },
  }),
  useInviteMember: idleMutation,
  useCancelInvite: idleMutation,
  useLeaveHousehold: idleMutation,
  useCreateMember: idleMutation,
  useUpdateMember: idleMutation,
  useDeleteMember: idleMutation,
  useUpdateMemberRole: idleMutation,
  useRemoveMember: idleMutation,
}));

import { HouseholdMembersSection } from "./HouseholdMembersSection";

describe("HouseholdMembersSection", () => {
  it.each([
    ["admin", true],
    ["member", false],
  ] as const)("%s sees the invite form: %p", (role, editable) => {
    currentRole = role;
    renderWithProviders(<HouseholdMembersSection />);
    expect(screen.queryByText("Invite member") !== null).toBe(editable);
  });
});
