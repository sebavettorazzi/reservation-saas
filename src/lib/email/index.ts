export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Development sender: prints the email to the server console instead of
 * delivering it. Never used in production unless EMAIL_PROVIDER=console is set
 * explicitly, because it would write reset links to the logs.
 */
export class ConsoleEmailSender implements EmailSender {
  async send(message: EmailMessage) {
    console.info(
      [
        "[email] ------------------------------------------------------------",
        `[email] To: ${message.to}`,
        `[email] Subject: ${message.subject}`,
        "[email]",
        ...message.text.split("\n").map((line) => `[email] ${line}`),
        "[email] ------------------------------------------------------------",
      ].join("\n")
    );
  }
}

/**
 * Production fallback when no provider is configured: refuses to send and
 * logs a warning without the message body, so secrets never reach the logs.
 */
export class DisabledEmailSender implements EmailSender {
  async send(message: EmailMessage) {
    console.warn(
      `[email] EMAIL_PROVIDER is not configured; dropped "${message.subject}" for ${message.to}.`
    );
  }
}

let overrideSender: EmailSender | null = null;

/** Plug in a different sender (a real provider, or a fake in tests). */
export function setEmailSender(sender: EmailSender | null) {
  overrideSender = sender;
}

export function getEmailSender(): EmailSender {
  if (overrideSender) {
    return overrideSender;
  }

  const provider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();

  if (provider === "console") {
    return new ConsoleEmailSender();
  }

  if (provider) {
    console.warn(`[email] Unknown EMAIL_PROVIDER "${provider}".`);
  }

  return process.env.NODE_ENV === "production" ? new DisabledEmailSender() : new ConsoleEmailSender();
}

export async function sendEmail(message: EmailMessage) {
  await getEmailSender().send(message);
}
