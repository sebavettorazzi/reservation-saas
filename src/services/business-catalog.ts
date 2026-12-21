import { prisma } from "@/lib/prisma";

function getArgentinaDayBounds(dateValue: string) {
  const [year, month, day] = dateValue.split("-").map(Number);

  const start = new Date(Date.UTC(year, month - 1, day, 3, 0, 0, 0));
  const end = new Date(Date.UTC(year, month - 1, day + 1, 2, 59, 59, 999));

  return { start, end };
}

export async function listBookingBusinesses() {
  return prisma.business.findMany({
    where: { suspendedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      category: true,
      plan: true,
      tagline: true,
      description: true,
      _count: {
        select: {
          services: true,
          staff: { where: { active: true } },
        },
      },
    },
  });
}

/** Tarifas que se pueden reservar: las que tienen al menos una cancha activa. */
export async function listBusinessServices(businessId: string, options: { includeSuspended?: boolean } = {}) {
  return prisma.service.findMany({
    where: {
      businessId,
      ...(options.includeSuspended ? {} : { business: { suspendedAt: null } }),
      staff: { some: { staff: { active: true } } },
    },
    orderBy: [{ duration: "asc" }, { price: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      duration: true,
      price: true,
      businessId: true,
      _count: {
        select: {
          staff: { where: { staff: { active: true } } },
        },
      },
    },
  });
}

/**
 * Negocio para la página pública. Null si no existe o está suspendido (salvo
 * includeSuspended, para que el super admin pueda ver la página igual).
 */
export async function getBusinessBySlug(slug: string, options: { includeSuspended?: boolean } = {}) {
  const business = await prisma.business.findFirst({
    where: { slug, ...(options.includeSuspended ? {} : { suspendedAt: null }) },
    select: {
      id: true,
      name: true,
      slug: true,
      category: true,
      plan: true,
      tagline: true,
      description: true,
      logoUrl: true,
      coverImageUrl: true,
      createdAt: true,
      staff: {
        where: { active: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
        },
      },
      _count: {
        select: {
          staff: { where: { active: true } },
          services: true,
          appointments: true,
        },
      },
    },
  });

  if (!business) {
    return null;
  }

  const services = await listBusinessServices(business.id, options);

  return {
    ...business,
    services,
  };
}

export async function listBusinessAppointmentsBySlug(
  slug: string,
  date: string
) {
  const business = await prisma.business.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      plan: true,
      category: true,
      _count: {
        select: {
          staff: true,
          services: true,
        },
      },
    },
  });

  if (!business) {
    return null;
  }

  const { start, end } = getArgentinaDayBounds(date);

  const appointments = await prisma.appointment.findMany({
    where: {
      businessId: business.id,
      startTime: {
        gte: start,
        lte: end,
      },
    },
    orderBy: [{ startTime: "asc" }],
    include: {
      customer: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
        },
      },
      service: {
        select: {
          id: true,
          name: true,
          duration: true,
          price: true,
        },
      },
      staff: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  return {
    business,
    appointments,
  };
}
