import type {
  AcceptInviteInput,
  AssignableRole,
  AuthSessionResponse,
  CreateMemberInput,
  HouseholdDetailResponse,
  HouseholdResponse,
  HouseholdExport,
  ImportOptions,
  ImportResult,
  ImportValidationResponse,
  InviteCreateResponse,
  InviteDetailResponse,
  MemberResponse,
  MemberWithUserResponse,
  MembershipResponse,
  PendingInviteResponse,
  UpdateMemberInput,
} from "@finplan/shared";
import { apiClient } from "../lib/api";

// The wire types are defined once, in @finplan/shared (responses.ts). These
// names are the ones the components use.
export type Household = HouseholdResponse;
/** A member profile with its account, as the member lists return it. */
export type Member = MemberWithUserResponse;
export type HouseholdInvite = PendingInviteResponse;
export type HouseholdDetails = HouseholdDetailResponse;
export type Membership = MembershipResponse;
export type InviteInfo = InviteDetailResponse;

export const householdService = {
  async getHouseholds(): Promise<Membership[]> {
    return apiClient.get<Membership[]>("/api/households");
  },

  async createHousehold(name: string): Promise<Household> {
    return apiClient.post<Household>("/api/households", { name });
  },

  async switchHousehold(id: string): Promise<void> {
    await apiClient.post<void>(`/api/households/${id}/switch`);
  },

  async getHouseholdDetails(id: string): Promise<HouseholdDetails> {
    return apiClient.get<HouseholdDetails>(`/api/households/${id}`);
  },

  async renameHousehold(id: string, name: string): Promise<Household> {
    return apiClient.patch<Household>(`/api/households/${id}`, { name });
  },

  async inviteMember(
    householdId: string,
    email: string,
    name: string,
    role?: AssignableRole
  ): Promise<InviteCreateResponse> {
    return apiClient.post<InviteCreateResponse>(`/api/households/${householdId}/invite`, {
      email,
      name,
      ...(role !== undefined ? { role } : {}),
    });
  },

  async regenerateInvite(
    householdId: string,
    inviteId: string,
    email: string,
    name: string
  ): Promise<InviteCreateResponse> {
    await this.cancelInvite(householdId, inviteId);
    return this.inviteMember(householdId, email, name);
  },

  async removeMember(householdId: string, memberId: string): Promise<void> {
    await apiClient.delete<void>(`/api/households/${householdId}/members/${memberId}`);
  },

  async cancelInvite(householdId: string, inviteId: string): Promise<void> {
    await apiClient.delete<void>(`/api/households/${householdId}/invites/${inviteId}`);
  },

  async leaveHousehold(householdId: string): Promise<void> {
    await apiClient.delete<void>(`/api/households/${householdId}/leave`);
  },

  async deleteHousehold(householdId: string): Promise<void> {
    await apiClient.delete<void>(`/api/households/${householdId}`);
  },

  async validateInvite(token: string): Promise<InviteInfo> {
    return apiClient.get<InviteInfo>(`/api/auth/invite/${token}`);
  },

  async acceptInvite(token: string, data: AcceptInviteInput) {
    return apiClient.post<AuthSessionResponse>(`/api/auth/invite/${token}/accept`, data);
  },

  async joinViaInvite(token: string): Promise<Household> {
    return apiClient.post<Household>(`/api/auth/invite/${token}/join`);
  },

  async listMembers(householdId: string): Promise<Member[]> {
    return apiClient.get<Member[]>(`/api/households/${householdId}/member-profiles`);
  },

  async createMember(householdId: string, data: CreateMemberInput): Promise<MemberResponse> {
    return apiClient.post<MemberResponse>(`/api/households/${householdId}/member-profiles`, data);
  },

  async updateMember(
    householdId: string,
    memberId: string,
    data: UpdateMemberInput
  ): Promise<MemberResponse> {
    return apiClient.patch<MemberResponse>(
      `/api/households/${householdId}/member-profiles/${memberId}`,
      data
    );
  },

  async deleteMember(
    householdId: string,
    memberId: string,
    reassignToMemberId?: string
  ): Promise<void> {
    await apiClient.delete<void>(
      `/api/households/${householdId}/member-profiles/${memberId}`,
      reassignToMemberId ? { reassignToMemberId } : undefined
    );
  },

  async exportHousehold(): Promise<HouseholdExport> {
    return apiClient.get<HouseholdExport>("/api/households/export");
  },

  async validateImport(data: unknown): Promise<ImportValidationResponse> {
    return apiClient.post<ImportValidationResponse>(
      "/api/households/validate-import",
      data
    );
  },

  async importHousehold(data: unknown, mode: ImportOptions["mode"]): Promise<ImportResult> {
    return apiClient.post<ImportResult>(`/api/households/import?mode=${mode}`, data);
  },
};
