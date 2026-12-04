import { randomBytes } from "node:crypto";
import { hashSessionToken } from "./auth";
import { hashPassword } from "./password";
import { prisma } from "./prisma";

export const PASSWORD_RESET_DURATION_MS = 1000 * 60 * 60;
const RESEND_COOLDOWN_MS = 1000 * 60;
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Creates a single-use reset token for the user. Only the SHA-256 hash is
 * stored, like session tokens. Returns null when a token was issued in the last
 * minute, to keep the endpoint from being used to flood an inbox.
 */
export async function createPasswordResetToken(userId: string) {
  const now = Date.now();
  const recent = await prisma.passwordResetToken.findFirst({
    where: {
      userId,
      usedAt: null,
      createdAt: { gt: new Date(now - RESEND_COOLDOWN_MS) },
    },
    select: { id: true },
  });

  if (recent) {
    return null;
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + PASSWORD_RESET_DURATION_MS);

  await prisma.$transaction([
    // Only the newest link works.
    prisma.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
    prisma.passwordResetToken.create({
      data: { userId, tokenHash: hashSessionToken(token), expiresAt },
    }),
  ]);

  return { token, expiresAt };
}

export async function findValidPasswordResetToken(token: string) {
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashSessionToken(token) },
  });

  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    return null;
  }

  return record;
}

/**
 * Sets the new password, burns the token and signs the user out of every
 * existing session. Returns the user id, or null if the token is not valid.
 */
export async function resetPasswordWithToken(token: string, newPassword: string) {
  const tokenHash = hashSessionToken(token);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // Conditional update so two concurrent requests cannot both use the token.
    const claimed = await tx.passwordResetToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });

    if (claimed.count !== 1) {
      return null;
    }

    const record = await tx.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash },
      select: { userId: true },
    });

    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash: hashPassword(newPassword) },
    });
    await tx.session.deleteMany({ where: { userId: record.userId } });
    await tx.passwordResetToken.deleteMany({
      where: { userId: record.userId, usedAt: null },
    });

    return record.userId;
  });
}

export function buildAppUrl(path: string, req: Request) {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();

  if (configured) {
    return new URL(path, configured).toString();
  }

  if (process.env.NODE_ENV === "production") {
    // The Host header is client controlled; never build emailed links from it in production.
    throw new Error("NEXT_PUBLIC_APP_URL must be set to send password reset links.");
  }

  return new URL(path, new URL(req.url).origin).toString();
}
