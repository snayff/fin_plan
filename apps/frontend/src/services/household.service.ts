import type {
  AcceptInviteInput,
  AssignableRole,
  CreateMemberInput,
  HouseholdRole,
  ImportOptions,
  InviteCreateResponse,
  UpdateMemberInput,
} from "@finplan/shared";
import { apiClient } from "../lib/api";
import type { AuthResponse } from "./auth.service";

export interface Household {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Member {
  id: string;
  householdId: string;
  userId: string | null;
  name: string;
  role: HouseholdRole;
  dateOfBirth: string | null;
  retirementYear: number | null;
  joinedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface HouseholdInvite {
  id: string;
  email: string;
  expiresAt: string;
  createdAt: string;
}

export interface HouseholdDetails extends Household {
  memberProfiles: Member[];
  invites: HouseholdInvite[];
}

export interface Membership {
  id: string;
  householdId: string;
  userId: string | null;
  name: string;
  role: HouseholdRole;
  joinedAt: string;
  household: Household & {
    _count: { memberProfiles: number };
  };
}

export interface InviteInfo {
  householdId: string;
  householdName: string;
  emailRequired: boolean;
  maskedInvitedEmail: string | null;
}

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
    return apiClient.post<AuthResponse>(`/api/auth/invite/${token}/accept`, data);
  },

  async joinViaInvite(token: string): Promise<Household> {
    return apiClient.post<Household>(`/api/auth/invite/${token}/join`);
  },

  async listMembers(householdId: string): Promise<Member[]> {
    return apiClient.get<Member[]>(`/api/households/${householdId}/member-profiles`);
  },

  async createMember(householdId: string, data: CreateMemberInput): Promise<Member> {
    return apiClient.post<Member>(`/api/households/${householdId}/member-profiles`, data);
  },

  async updateMember(
    householdId: string,
    memberId: string,
    data: UpdateMemberInput
  ): Promise<Member> {
    return apiClient.patch<Member>(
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

  async exportHousehold(): Promise<unknown> {
    return apiClient.get<unknown>("/api/households/export");
  },

  async validateImport(data: unknown): Promise<{ valid: boolean; errors?: string[] }> {
    return apiClient.post<{ valid: boolean; errors?: string[] }>(
      "/api/households/validate-import",
      data
    );
  },

  async importHousehold(
    data: unknown,
    mode: ImportOptions["mode"]
  ): Promise<{ success: boolean; householdId: string; backupId?: string }> {
    return apiClient.post<{ success: boolean; householdId: string; backupId?: string }>(
      `/api/households/import?mode=${mode}`,
      data
    );
  },
};
