import { AuditAction } from "@finplan/shared";
import type { AcceptInviteInput } from "@finplan/shared";
import { householdService } from "./household.service";
import { auditEvent } from "./audit.service";
import type { AuthResponse } from "./auth.service";
import type { RequestContext } from "./auth-flow.service";

/**
 * Invite acceptance by a new user: the account is created, joined to the
 * household and signed in by householdService.acceptInvite, then the
 * registration is audited. The route only sets the refresh cookie.
 */
export const inviteFlowService = {
  async acceptInvite(
    token: string,
    input: AcceptInviteInput,
    ctx: RequestContext
  ): Promise<AuthResponse> {
    const session = await householdService.acceptInvite(token, input, ctx);
    await auditEvent({
      userId: session.user.id,
      action: AuditAction.REGISTER,
      resource: "user",
      resourceId: session.user.id,
      metadata: { via: "invite" },
      ...ctx,
    });
    return session;
  },

  /** What the invite landing page shows before sign-up. */
  async describeInvite(token: string) {
    const invite = await householdService.validateInviteToken(token);
    return {
      householdId: invite.householdId,
      householdName: invite.household.name,
      emailRequired: Boolean(invite.email),
      maskedInvitedEmail: invite.email ? maskInviteEmail(invite.email) : null,
    };
  },
};

/** Show only the first character of the local part, e.g. `j***@example.com`. */
export function maskInviteEmail(email: string): string {
  const atIndex = email.indexOf("@");
  const localPart = atIndex >= 0 ? email.slice(0, atIndex) : email;
  const domain = atIndex >= 0 ? email.slice(atIndex + 1) : "";
  const visibleLocal = localPart.slice(0, 1);
  const maskedLocal = `${visibleLocal}${"*".repeat(Math.max(2, localPart.length - 1))}`;
  return `${maskedLocal}@${domain}`;
}
