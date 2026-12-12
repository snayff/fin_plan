import nodemailer from "nodemailer";
import { config } from "../config/env";

/**
 * Minimal mailer abstraction.
 *
 * Password-reset (and any future transactional) email flows call through here.
 *
 * - SMTP configured: the message is delivered through a nodemailer SMTP
 *   transport. Delivery failures reject, so the caller decides how to report
 *   them (the forgot-password route logs them without changing its generic
 *   response).
 * - SMTP not configured, outside production: a logged no-op. The reset link is
 *   written to the log so local development works without a mail server.
 * - SMTP not configured, in production: rejects with `MailNotConfiguredError`.
 *   Mail cannot be sent, and saying so beats a silent success.
 *
 * A partial SMTP configuration (some of host/user/pass set) is rejected at
 * boot by the env schema, so it never reaches this module.
 */

/** The subset of a logger this module needs. Satisfied by Fastify's pino logger and by `console`. */
export interface MailerLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

const defaultLogger: MailerLogger = {
  info: (...args) => console.info(...args),
  warn: (...args) => console.warn(...args),
  error: (...args) => console.error(...args),
};

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Thrown when a send is attempted in production without SMTP settings. */
export class MailNotConfiguredError extends Error {
  constructor() {
    super("SMTP is not configured: set SMTP_HOST, SMTP_USER and SMTP_PASS to send email");
    this.name = "MailNotConfiguredError";
  }
}

export function isSmtpConfigured(): boolean {
  return Boolean(config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASS);
}

/** Build the frontend reset link the user follows to complete a password reset. */
export function buildPasswordResetUrl(token: string): string {
  const base = config.APP_URL.replace(/\/$/, "");
  return `${base}/reset-password?token=${encodeURIComponent(token)}`;
}

function createTransport() {
  return nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
  });
}

/**
 * Send an email. Outside production with no SMTP settings this logs the
 * message and resolves. Otherwise it rejects when the message cannot be
 * delivered.
 */
export async function sendEmail(
  message: EmailMessage,
  logger: MailerLogger = defaultLogger
): Promise<void> {
  if (!isSmtpConfigured()) {
    if (config.NODE_ENV === "production") {
      throw new MailNotConfiguredError();
    }
    logger.info(
      { to: message.to, subject: message.subject },
      "SMTP not configured — email not sent (dev no-op). See message text in logs."
    );
    logger.info({ text: message.text }, "Email body (dev only)");
    return;
  }

  await createTransport().sendMail({
    from: config.FROM_EMAIL,
    to: message.to,
    subject: message.subject,
    text: message.text,
    ...(message.html !== undefined ? { html: message.html } : {}),
  });
}

/**
 * Send a password-reset email. The token is embedded in a frontend link.
 * Callers that must avoid account enumeration simply skip calling this when
 * there is no matching user.
 */
export async function sendPasswordResetEmail(
  email: string,
  token: string,
  logger: MailerLogger = defaultLogger
): Promise<void> {
  const resetUrl = buildPasswordResetUrl(token);
  const text = [
    "We received a request to reset your finplan password.",
    "",
    "Follow this link to choose a new password (valid for 1 hour):",
    resetUrl,
    "",
    "If you didn't request this, you can safely ignore this email — your password won't change.",
  ].join("\n");

  await sendEmail(
    {
      to: email,
      subject: "Reset your finplan password",
      text,
    },
    logger
  );
}
