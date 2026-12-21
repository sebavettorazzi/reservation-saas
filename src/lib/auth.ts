import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./prisma";
import { isSuperAdminEmail } from "./superadmin";

export const SESSION_COOKIE_NAME = "reservation_session";
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 14;

export function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createUserSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashSessionToken(token),
      expiresAt,
    },
  });

  return { token, expiresAt };
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: true },
  });

  if (!session || session.expiresAt <= new Date()) {
    return null;
  }

  return session.user;
}

/** El usuario logueado si es super admin (ver src/lib/superadmin.ts); si no, null. */
export async function getSuperAdmin() {
  const user = await getCurrentUser();
  return user && isSuperAdminEmail(user.email) ? user : null;
}

/**
 * El negocio `slug` si el usuario puede administrarlo: es el dueño, es uno de
 * sus administradores o es super admin (ve todos los negocios).
 */
export async function getOwnedBusiness(user: { id: string; email: string }, slug: string) {
  const select = { id: true, slug: true, name: true, plan: true } as const;

  if (isSuperAdminEmail(user.email)) {
    return prisma.business.findUnique({ where: { slug }, select });
  }

  // Un negocio suspendido solo lo ve el super admin (para revisarlo o reactivarlo).
  return prisma.business.findFirst({
    where: {
      slug,
      suspendedAt: null,
      OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }],
    },
    select,
  });
}

/** true si el usuario es admin del negocio `slug` y ese negocio está suspendido. */
export async function isSuspendedAdmin(user: { id: string }, slug: string) {
  const business = await prisma.business.findFirst({
    where: {
      slug,
      suspendedAt: { not: null },
      OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }],
    },
    select: { id: true },
  });
  return Boolean(business);
}

/**
 * true si el usuario administra algún negocio y todos están suspendidos: no
 * puede entrar. Un usuario sin negocios (o con alguno activo) no queda bloqueado.
 */
export async function isLockedBySuspension(user: { id: string; email: string }) {
  if (isSuperAdminEmail(user.email)) {
    return false;
  }

  const businesses = await prisma.business.findMany({
    where: { OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }] },
    select: { suspendedAt: true },
  });

  return businesses.length > 0 && businesses.every((business) => business.suspendedAt !== null);
}

/** A dónde mandar al usuario después de entrar. */
export async function getHomePath(user: { id: string; email: string }) {
  if (isSuperAdminEmail(user.email)) {
    return "/superadmin";
  }

  const business = await prisma.business.findFirst({
    where: {
      slug: { not: null },
      suspendedAt: null,
      OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }],
    },
    orderBy: { createdAt: "asc" },
    select: { slug: true },
  });

  return business?.slug ? `/business/${business.slug}/dashboard` : "/";
}

export async function deleteCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    await prisma.session.deleteMany({
      where: { tokenHash: hashSessionToken(token) },
    });
  }
}
