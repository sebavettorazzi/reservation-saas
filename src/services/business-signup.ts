import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import type { BusinessSignupInput } from "@/contracts/signup.contract";

export type BusinessSignupResult =
  | { status: "email_taken" }
  | { status: "slug_taken"; slug: string }
  | {
      status: "ok";
      user: { id: string; name: string; email: string };
      business: { id: string; name: string; slug: string };
    };

export function slugifyBusinessName(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function isUniqueViolation(error: unknown, field: string) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }

  const target = error.meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? "")];

  return fields.some((value) => value.includes(field));
}

export async function findAvailableSlug(base: string) {
  const root = base.length >= 3 ? base : `${base || "negocio"}-turnos`.replace(/^-/, "");

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? root : `${root.slice(0, 56)}-${attempt + 1}`;
    const existing = await prisma.business.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });

    if (!existing) {
      return candidate;
    }
  }

  return `${root.slice(0, 51)}-${Date.now().toString(36)}`;
}

/**
 * Creates a business together with its first admin (the owner user) in a single
 * transaction. When no slug is given, one is derived from the business name and
 * suffixed until it is free; an explicit slug that is already taken is rejected.
 */
export async function signUpBusiness(input: BusinessSignupInput): Promise<BusinessSignupResult> {
  const { owner, business } = input;

  const existingUser = await prisma.user.findUnique({
    where: { email: owner.email },
    select: { id: true },
  });

  if (existingUser) {
    return { status: "email_taken" };
  }

  let slug: string;

  if (business.slug) {
    const slugOwner = await prisma.business.findUnique({
      where: { slug: business.slug },
      select: { id: true },
    });

    if (slugOwner) {
      return { status: "slug_taken", slug: business.slug };
    }

    slug = business.slug;
  } else {
    slug = await findAvailableSlug(slugifyBusinessName(business.name));
  }

  try {
    const user = await prisma.user.create({
      data: {
        name: owner.name,
        email: owner.email,
        passwordHash: hashPassword(owner.password),
        businesses: {
          create: {
            name: business.name,
            slug,
            category: business.category,
            plan: "BASE",
            tagline: business.tagline || null,
          },
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        businesses: {
          select: { id: true, name: true, slug: true },
          take: 1,
        },
      },
    });

    const createdBusiness = user.businesses[0];

    return {
      status: "ok",
      user: { id: user.id, name: user.name, email: user.email },
      business: { id: createdBusiness.id, name: createdBusiness.name, slug: createdBusiness.slug ?? slug },
    };
  } catch (error) {
    // Another signup can win the race between the checks above and the insert.
    if (isUniqueViolation(error, "email")) {
      return { status: "email_taken" };
    }

    if (isUniqueViolation(error, "slug")) {
      return { status: "slug_taken", slug };
    }

    throw error;
  }
}
