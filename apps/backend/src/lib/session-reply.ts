import type { FastifyReply } from "fastify";
import type { AuthResponse } from "../services/auth.service";
import { setRefreshTokenCookie } from "./refresh-cookie";

/**
 * Finish a sign-in response: put the refresh token in its httpOnly cookie and
 * send only the user and access token. Shared by register, login and invite
 * accept so every new session reaches the client the same way.
 */
export function replyWithSession(
  reply: FastifyReply,
  session: AuthResponse,
  { rememberMe, statusCode }: { rememberMe: boolean; statusCode: 200 | 201 }
) {
  setRefreshTokenCookie(reply, session.refreshToken, { rememberMe });
  return reply.status(statusCode).send({ user: session.user, accessToken: session.accessToken });
}
