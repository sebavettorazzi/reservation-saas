import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import type { AdminAccountInput, CreateBusinessInput } from "@/contracts/super-admin.contract";
import { findAvailableSlug, isUniqueViolation, slugifyBusinessName } from "./business-signup";

/**
 * Operaciones del panel /superadmin: ver todos los negocios, crearlos, darles
 * administradores y resetear contraseñas. Los permisos se chequean en las
 * rutas (getSuperAdmin); acá solo están las reglas.
 */

const userSummary = { id: true, name: true, email: true } as const;

export async function listBusinessesForSuperAdmin() {
  const businesses = await prisma.business.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      category: true,
      plan: true,
      logoUrl: true,
      coverImageUrl: true,
      suspendedAt: true,
      createdAt: true,
      owner: { select: userSummary },
      members: {
        orderBy: { createdAt: "asc" },
        select: { user: { select: userSummary } },
      },
      _count: { select: { services: true, staff: true, appointments: true } },
    },
  });

  return businesses.map(({ members, _count, createdAt, suspendedAt, ...business }) => ({
    ...business,
    createdAt: createdAt.toISOString(),
    suspendedAt: suspendedAt?.toISOString() ?? null,
    admins: [
      { ...business.owner, role: "OWNER" as const },
      ...members
        .map((member) => member.user)
        .filter((user) => user.id !== business.owner.id)
        .map((user) => ({ ...user, role: "ADMIN" as const })),
    ],
    counts: { services: _count.services, resources: _count.staff, appointments: _count.appointments },
  }));
}

export type SuperAdminBusiness = Awaited<ReturnType<typeof listBusinessesForSuperAdmin>>[number];

type AccountResult =
  | { status: "password_required" }
  | { status: "ok"; userId: string; created: boolean };

/** Usa la cuenta existente de ese email o crea una nueva con la contraseña dada. */
async function findOrCreateAccount(tx: Prisma.TransactionClient, admin: AdminAccountInput): Promise<AccountResult> {
  const existing = await tx.user.findUnique({ where: { email: admin.email }, select: { id: true } });

  if (existing) {
    return { status: "ok", userId: existing.id, created: false };
  }

  if (!admin.password) {
    return { status: "password_required" };
  }

  const user = await tx.user.create({
    data: { name: admin.name, email: admin.email, passwordHash: hashPassword(admin.password) },
    select: { id: true },
  });

  return { status: "ok", userId: user.id, created: true };
}

export type CreateBusinessResult =
  | { status: "slug_taken"; slug: string }
  | { status: "name_taken" }
  | { status: "password_required" }
  | { status: "ok"; business: { name: string; slug: string }; createdAccount: boolean };

export async function createBusinessWithAdmin(input: CreateBusinessInput): Promise<CreateBusinessResult> {
  const { business, admin } = input;
  let slug: string;

  if (business.slug) {
    const taken = await prisma.business.findUnique({ where: { slug: business.slug }, select: { id: true } });

    if (taken) {
      return { status: "slug_taken", slug: business.slug };
    }

    slug = business.slug;
  } else {
    slug = await findAvailableSlug(slugifyBusinessName(business.name));
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const account = await findOrCreateAccount(tx, admin);

      if (account.status !== "ok") {
        return account;
      }

      const created = await tx.business.create({
        data: {
          name: business.name,
          slug,
          category: business.category,
          plan: business.plan,
          ownerId: account.userId,
        },
        select: { name: true, slug: true },
      });

      return {
        status: "ok" as const,
        business: { name: created.name, slug: created.slug ?? slug },
        createdAccount: account.created,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error, "slug")) {
      return { status: "slug_taken", slug };
    }

    // Business tiene @@unique([name, ownerId]): ese dueño ya tiene un negocio con ese nombre.
    if (isUniqueViolation(error, "name")) {
      return { status: "name_taken" };
    }

    throw error;
  }
}

export type AddAdminResult =
  | { status: "business_not_found" }
  | { status: "password_required" }
  | { status: "already_admin" }
  | { status: "ok"; createdAccount: boolean };

export async function addBusinessAdmin(slug: string, admin: AdminAccountInput): Promise<AddAdminResult> {
  const business = await prisma.business.findUnique({
    where: { slug },
    select: { id: true, ownerId: true, members: { select: { userId: true } } },
  });

  if (!business) {
    return { status: "business_not_found" };
  }

  return prisma.$transaction(async (tx) => {
    const account = await findOrCreateAccount(tx, admin);

    if (account.status !== "ok") {
      return account;
    }

    const alreadyAdmin =
      business.ownerId === account.userId || business.members.some((member) => member.userId === account.userId);

    if (alreadyAdmin) {
      return { status: "already_admin" as const };
    }

    await tx.businessMember.create({ data: { businessId: business.id, userId: account.userId } });

    return { status: "ok" as const, createdAccount: account.created };
  });
}

export type RemoveAdminResult = { status: "business_not_found" | "is_owner" | "not_admin" | "ok" };

/** Le quita el acceso a un administrador extra. Al dueño no se lo puede quitar. */
export async function removeBusinessAdmin(slug: string, userId: string): Promise<RemoveAdminResult> {
  const business = await prisma.business.findUnique({ where: { slug }, select: { id: true, ownerId: true } });

  if (!business) {
    return { status: "business_not_found" };
  }

  if (business.ownerId === userId) {
    return { status: "is_owner" };
  }

  const { count } = await prisma.businessMember.deleteMany({ where: { businessId: business.id, userId } });

  return { status: count > 0 ? "ok" : "not_admin" };
}

/**
 * Pone una contraseña nueva y cierra las sesiones abiertas de ese usuario, así
 * nadie sigue adentro con la anterior.
 */
export async function setUserPassword(userId: string, password: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });

  if (!user) {
    return { status: "user_not_found" as const };
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash: hashPassword(password) } }),
    prisma.session.deleteMany({ where: { userId } }),
    prisma.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
  ]);

  return { status: "ok" as const };
}

/** Cambia el logo y la portada de un negocio (null = sin imagen). */
export async function updateBusinessBranding(slug: string, branding: { logoUrl: string | null; coverImageUrl: string | null }) {
  const business = await prisma.business.findUnique({ where: { slug }, select: { id: true } });

  if (!business) {
    return { status: "business_not_found" as const };
  }

  const updated = await prisma.business.update({
    where: { id: business.id },
    data: branding,
    select: { logoUrl: true, coverImageUrl: true },
  });

  return { status: "ok" as const, branding: updated };
}

/**
 * Suspende o reactiva un negocio. Suspendido: sus admins no entran al panel,
 * la página pública y los torneos muestran "Servicio no disponible" y no sale
 * ningún WhatsApp. No borra nada: al reactivarlo queda todo como estaba.
 */
export async function setBusinessSuspended(slug: string, suspended: boolean) {
  const business = await prisma.business.findUnique({ where: { slug }, select: { id: true, suspendedAt: true } });

  if (!business) {
    return { status: "business_not_found" as const };
  }

  if (Boolean(business.suspendedAt) === suspended) {
    return { status: "ok" as const, suspendedAt: business.suspendedAt?.toISOString() ?? null };
  }

  const updated = await prisma.business.update({
    where: { id: business.id },
    data: { suspendedAt: suspended ? new Date() : null },
    select: { suspendedAt: true },
  });

  return { status: "ok" as const, suspendedAt: updated.suspendedAt?.toISOString() ?? null };
}
