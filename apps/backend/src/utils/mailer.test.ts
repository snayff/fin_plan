import { describe, it, expect, mock, beforeEach } from "bun:test";

// The mailer reads SMTP config from env and sends through nodemailer. Both are
// mocked so each branch (configured, dev no-op, unconfigured production) runs
// without a live SMTP server. `config` is a mutable object so a test can
// switch branches before calling in.

const config = {
  NODE_ENV: "test" as "test" | "development" | "production",
  SMTP_HOST: undefined as string | undefined,
  SMTP_PORT: 587,
  SMTP_USER: undefined as string | undefined,
  SMTP_PASS: undefined as string | undefined,
  FROM_EMAIL: "noreply@example.com",
  APP_URL: "http://localhost:3000",
};
mock.module("../config/env", () => ({ config }));

const sendMail = mock(async (_message: unknown) => ({ messageId: "m-1" }));
const createTransport = mock((_options: unknown) => ({ sendMail }));
mock.module("nodemailer", () => ({ default: { createTransport } }));

const { sendPasswordResetEmail, buildPasswordResetUrl, MailNotConfiguredError } =
  await import("./mailer");

function captureLogger() {
  const logs: unknown[][] = [];
  const log = (...args: unknown[]) => {
    logs.push(args);
  };
  return { logs, logger: { info: log, warn: log, error: log } };
}

function configureSmtp() {
  config.SMTP_HOST = "smtp.example.com";
  config.SMTP_PORT = 465;
  config.SMTP_USER = "mailer";
  config.SMTP_PASS = "smtp-password";
}

beforeEach(() => {
  config.NODE_ENV = "test";
  config.SMTP_HOST = undefined;
  config.SMTP_PORT = 587;
  config.SMTP_USER = undefined;
  config.SMTP_PASS = undefined;
  sendMail.mockClear();
  sendMail.mockImplementation(async () => ({ messageId: "m-1" }));
  createTransport.mockClear();
});

describe("mailer (SMTP configured)", () => {
  it("sends the reset email through an SMTP transport built from config", async () => {
    configureSmtp();
    const { logger } = captureLogger();

    await sendPasswordResetEmail("user@example.com", "reset-token-123", logger);

    expect(createTransport).toHaveBeenCalledWith({
      host: "smtp.example.com",
      port: 465,
      secure: true,
      auth: { user: "mailer", pass: "smtp-password" },
    });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const sent = sendMail.mock.calls[0]![0] as {
      from: string;
      to: string;
      subject: string;
      text: string;
    };
    expect(sent.from).toBe("noreply@example.com");
    expect(sent.to).toBe("user@example.com");
    expect(sent.subject).toBe("Reset your finplan password");
    expect(sent.text).toContain("http://localhost:3000/reset-password?token=reset-token-123");
  });

  it("uses STARTTLS (secure: false) on a non-465 port", async () => {
    configureSmtp();
    config.SMTP_PORT = 587;

    await sendPasswordResetEmail("user@example.com", "t", captureLogger().logger);

    expect((createTransport.mock.calls[0]![0] as { secure: boolean }).secure).toBe(false);
  });

  it("rejects when delivery fails, so the caller can report it", async () => {
    configureSmtp();
    sendMail.mockImplementation(async () => {
      throw new Error("connection refused");
    });

    await expect(
      sendPasswordResetEmail("user@example.com", "t", captureLogger().logger)
    ).rejects.toThrow("connection refused");
  });
});

describe("mailer (SMTP not configured)", () => {
  it("is a logged no-op outside production", async () => {
    const { logs, logger } = captureLogger();

    await expect(
      sendPasswordResetEmail("user@example.com", "reset-token-123", logger)
    ).resolves.toBeUndefined();

    expect(createTransport).not.toHaveBeenCalled();
    expect(JSON.stringify(logs)).toContain("reset-token-123");
  });

  it("fails clearly in production instead of pretending to send", async () => {
    config.NODE_ENV = "production";
    const { logs, logger } = captureLogger();

    const result = sendPasswordResetEmail("user@example.com", "reset-token-123", logger);

    await expect(result).rejects.toBeInstanceOf(MailNotConfiguredError);
    await expect(result).rejects.toThrow("SMTP is not configured");
    expect(createTransport).not.toHaveBeenCalled();
    // The reset link must never reach production logs.
    expect(JSON.stringify(logs)).not.toContain("reset-token-123");
  });
});

describe("buildPasswordResetUrl", () => {
  it("builds the link from APP_URL", () => {
    expect(buildPasswordResetUrl("abc.def")).toBe(
      "http://localhost:3000/reset-password?token=abc.def"
    );
  });

  it("URL-encodes the token", () => {
    const url = buildPasswordResetUrl("a b/c");
    expect(url).not.toContain("a b/c");
    expect(url).toContain(encodeURIComponent("a b/c"));
  });
});
