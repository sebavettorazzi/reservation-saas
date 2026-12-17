import { randomUUID } from "crypto";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });
const DEMO_SALON_EMAIL = process.env.DEMO_SALON_EMAIL ?? "owner@test.com";
const DEMO_SALON_PASSWORD = process.env.DEMO_SALON_PASSWORD ?? "test1234";
const DEMO_ADMIN_EMAIL = process.env.DEMO_ADMIN_EMAIL ?? "dosdeabril@test.com";
const DEMO_ADMIN_PASSWORD = process.env.DEMO_ADMIN_PASSWORD ?? "test1234";

function buildUtcDate(daysFromToday: number, hour: number, minute = 0) {
  const now = new Date();

  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysFromToday,
      hour,
      minute,
      0,
      0
    )
  );
}

/** Próximo día abierto del complejo (lunes a sábado), contando desde hoy. */
function nextOpenDayOffset() {
  return new Date().getUTCDay() === 0 ? 1 : 0;
}

/** Fecha en horario argentino (UTC-3) a partir de hoy. */
function buildArgentinaDate(daysFromToday: number, hour: number, minute = 0) {
  return buildUtcDate(daysFromToday, hour + 3, minute);
}

async function resetBusinessData(businessId: string) {
  const services = await prisma.service.findMany({
    where: { businessId },
    select: { id: true },
  });

  const serviceIds = services.map((service) => service.id);

  await prisma.appointment.deleteMany({
    where: { businessId },
  });

  await prisma.expense.deleteMany({
    where: { businessId },
  });

  if (serviceIds.length > 0) {
    await prisma.staffService.deleteMany({
      where: {
        serviceId: {
          in: serviceIds,
        },
      },
    });
  }

  await prisma.customer.deleteMany({
    where: { businessId },
  });

  await prisma.staff.deleteMany({
    where: { businessId },
  });

  await prisma.service.deleteMany({
    where: { businessId },
  });
}

async function seedSalon() {
  const owner = await prisma.user.upsert({
    where: { email: DEMO_SALON_EMAIL },
    update: {
      name: "Salon Owner",
      passwordHash: hashPassword(DEMO_SALON_PASSWORD),
    },
    create: {
      id: randomUUID(),
      email: DEMO_SALON_EMAIL,
      name: "Salon Owner",
      passwordHash: hashPassword(DEMO_SALON_PASSWORD),
    },
  });

  const business = await prisma.business.upsert({
    where: {
      name_ownerId: {
        name: "Barber Shop Demo",
        ownerId: owner.id,
      },
    },
    update: {
      slug: "barber-shop-demo",
      category: "SALON",
      plan: "PREMIUM",
      tagline: "Turnos simples para una barberia moderna.",
      description:
        "Template premium para peluquerias y barberias con una experiencia de reserva clara.",
    },
    create: {
      id: randomUUID(),
      name: "Barber Shop Demo",
      slug: "barber-shop-demo",
      category: "SALON",
      plan: "PREMIUM",
      tagline: "Turnos simples para una barberia moderna.",
      description:
        "Template premium para peluquerias y barberias con una experiencia de reserva clara.",
      ownerId: owner.id,
    },
  });

  await resetBusinessData(business.id);

  const staff = await Promise.all([
    prisma.staff.create({
      data: {
        id: randomUUID(),
        name: "Juan",
        businessId: business.id,
      },
    }),
    prisma.staff.create({
      data: {
        id: randomUUID(),
        name: "Pedro",
        businessId: business.id,
      },
    }),
    prisma.staff.create({
      data: {
        id: randomUUID(),
        name: "Lucia",
        businessId: business.id,
      },
    }),
  ]);

  const services = await Promise.all([
    prisma.service.create({
      data: {
        id: randomUUID(),
        name: "Corte de pelo",
        description: "Corte clasico con terminacion prolija.",
        duration: 30,
        price: 15,
        businessId: business.id,
      },
    }),
    prisma.service.create({
      data: {
        id: randomUUID(),
        name: "Barba",
        description: "Perfilado y arreglo de barba.",
        duration: 20,
        price: 10,
        businessId: business.id,
      },
    }),
  ]);

  for (const member of staff) {
    for (const service of services) {
      await prisma.staffService.create({
        data: {
          staffId: member.id,
          serviceId: service.id,
        },
      });
    }
  }

  const customers = await Promise.all([
    prisma.customer.create({
      data: {
        id: randomUUID(),
        name: "Cliente 1",
        email: "cliente1@demo.com",
        phone: "+54 11 4000 0001",
        businessId: business.id,
      },
    }),
    prisma.customer.create({
      data: {
        id: randomUUID(),
        name: "Cliente 2",
        email: "cliente2@demo.com",
        phone: "+54 11 4000 0002",
        businessId: business.id,
      },
    }),
  ]);

  await prisma.appointment.create({
    data: {
      id: randomUUID(),
      businessId: business.id,
      serviceId: services[0].id,
      customerId: customers[0].id,
      staffId: staff[0].id,
      startTime: buildUtcDate(1, 14, 0),
      endTime: buildUtcDate(1, 14, 30),
      status: "CONFIRMED",
      priceSnapshot: services[0].price,
    },
  });

  return {
    owner,
    business,
    staff,
    services,
    customers,
  };
}

async function seedSportsComplex() {
  const owner = await prisma.user.upsert({
    where: { email: DEMO_ADMIN_EMAIL },
    update: {
      name: "Administrador 2 de Abril",
      passwordHash: hashPassword(DEMO_ADMIN_PASSWORD),
    },
    create: {
      id: randomUUID(),
      email: DEMO_ADMIN_EMAIL,
      name: "Administrador 2 de Abril",
      passwordHash: hashPassword(DEMO_ADMIN_PASSWORD),
    },
  });

  const business = await prisma.business.upsert({
    where: {
      name_ownerId: {
        name: "2 de Abril",
        ownerId: owner.id,
      },
    },
    update: {
      slug: "2-de-abril",
      category: "SPORTS",
      plan: "PREMIUM",
      tagline: "Reservas online para las canchas del complejo 2 de Abril.",
      description:
        "Complejo de futbol con una cancha sintetica y dos de cesped natural, inspirado en la historia de su fundador excombatiente de Malvinas.",
      logoUrl: "/brand/malvinas-silhouette.png",
      coverImageUrl: "/brand/football-pitch-night.jpeg",
    },
    create: {
      id: randomUUID(),
      name: "2 de Abril",
      slug: "2-de-abril",
      category: "SPORTS",
      plan: "PREMIUM",
      tagline: "Reservas online para las canchas del complejo 2 de Abril.",
      description:
        "Complejo de futbol con una cancha sintetica y dos de cesped natural, inspirado en la historia de su fundador excombatiente de Malvinas.",
      logoUrl: "/brand/malvinas-silhouette.png",
      coverImageUrl: "/brand/football-pitch-night.jpeg",
      ownerId: owner.id,
    },
  });

  await resetBusinessData(business.id);

  const courts = await Promise.all([
    prisma.staff.create({
      data: {
        id: randomUUID(),
        name: "Cancha sintetica",
        businessId: business.id,
      },
    }),
    prisma.staff.create({
      data: {
        id: randomUUID(),
        name: "Cancha cesped norte",
        businessId: business.id,
      },
    }),
    prisma.staff.create({
      data: {
        id: randomUUID(),
        name: "Cancha cesped sur",
        businessId: business.id,
      },
    }),
  ]);

  // Horario base real: lunes a viernes de 18 a 24 (último turno 23:00),
  // sábado de 15 a 24 (último turno 23:00) y domingo cerrado. Turnos de 1 hora.
  // El administrador lo cambia desde el panel, sección Horarios.
  await prisma.courtSchedule.createMany({
    data: courts.flatMap((court) =>
      Array.from({ length: 7 }, (_, weekday) => ({
        id: randomUUID(),
        staffId: court.id,
        weekday,
        startMinute: weekday === 6 ? 15 * 60 : 18 * 60,
        endMinute: 24 * 60,
        slotInterval: 60,
        isOpen: weekday !== 0,
      }))
    ),
  });

  const services = await Promise.all([
    prisma.service.create({
      data: {
        id: randomUUID(),
        name: "Cancha sintetica - 60 min",
        description: "Reserva de 60 minutos en la cancha sintetica.",
        duration: 60,
        price: 35,
        businessId: business.id,
      },
    }),
    prisma.service.create({
      data: {
        id: randomUUID(),
        name: "Cancha cesped natural - 60 min",
        description: "Reserva de 60 minutos en una cancha de cesped natural.",
        duration: 60,
        price: 28,
        businessId: business.id,
      },
    }),
  ]);

  await prisma.staffService.create({
    data: {
      staffId: courts[0].id,
      serviceId: services[0].id,
    },
  });

  await prisma.staffService.createMany({
    data: [
      {
        staffId: courts[1].id,
        serviceId: services[1].id,
      },
      {
        staffId: courts[2].id,
        serviceId: services[1].id,
      },
    ],
  });

  const customers = await Promise.all([
    prisma.customer.create({
      data: {
        id: randomUUID(),
        name: "Martin Perez",
        email: "martin@partido.com",
        phone: "+54 11 5555 1001",
        businessId: business.id,
      },
    }),
    prisma.customer.create({
      data: {
        id: randomUUID(),
        name: "Agustin Rojas",
        email: "agustin@partido.com",
        phone: "+54 11 5555 1002",
        businessId: business.id,
      },
    }),
    prisma.customer.create({
      data: {
        id: randomUUID(),
        name: "Nicolas Diaz",
        email: "nicolas@partido.com",
        phone: "+54 11 5555 1003",
        businessId: business.id,
      },
    }),
  ]);

  const openDay = nextOpenDayOffset();

  await prisma.appointment.createMany({
    data: [
      {
        id: randomUUID(),
        businessId: business.id,
        serviceId: services[0].id,
        customerId: customers[0].id,
        staffId: courts[0].id,
        startTime: buildArgentinaDate(openDay, 19, 0),
        endTime: buildArgentinaDate(openDay, 20, 0),
        status: "CONFIRMED",
        priceSnapshot: services[0].price,
      },
      {
        id: randomUUID(),
        businessId: business.id,
        serviceId: services[1].id,
        customerId: customers[1].id,
        staffId: courts[1].id,
        startTime: buildArgentinaDate(openDay, 20, 0),
        endTime: buildArgentinaDate(openDay, 21, 0),
        status: "CONFIRMED",
        priceSnapshot: services[1].price,
      },
      {
        id: randomUUID(),
        businessId: business.id,
        serviceId: services[1].id,
        customerId: customers[2].id,
        staffId: courts[2].id,
        startTime: buildArgentinaDate(openDay, 21, 0),
        endTime: buildArgentinaDate(openDay, 22, 0),
        status: "CONFIRMED",
        priceSnapshot: services[1].price,
      },
    ],
  });

  await prisma.expense.createMany({
    data: [
      {
        id: randomUUID(),
        businessId: business.id,
        title: "Mantenimiento de iluminacion",
        category: "Infraestructura",
        amount: 18000,
        notes: "Cambio de reflectores del sector sintetico.",
        expenseDate: buildUtcDate(0, 10, 0),
      },
      {
        id: randomUUID(),
        businessId: business.id,
        title: "Mantenimiento del cesped",
        category: "Canchas",
        amount: 24500,
        notes: "Corte, marcacion y riego de las canchas naturales.",
        expenseDate: buildUtcDate(1, 9, 0),
      },
      {
        id: randomUUID(),
        businessId: business.id,
        title: "Limpieza y vestuarios",
        category: "Operacion",
        amount: 9500,
        notes: "Servicio semanal de limpieza general.",
        expenseDate: buildUtcDate(2, 8, 30),
      },
    ],
  });

  return {
    owner,
    business,
    courts,
    services,
    customers,
  };
}

/**
 * El seed borra y recrea turnos, clientes, canchas y gastos de los negocios demo.
 * En un hosting (NODE_ENV=production o Render) exige SEED_CONFIRM_RESET=yes para
 * no borrar reservas reales por accidente.
 */
function assertSeedAllowed() {
  const isHosted = process.env.NODE_ENV === "production" || Boolean(process.env.RENDER);

  if (isHosted && process.env.SEED_CONFIRM_RESET !== "yes") {
    throw new Error(
      "El seed borra los turnos y clientes de 2 de Abril y del negocio demo. " +
        "Para correrlo en un hosting: SEED_CONFIRM_RESET=yes npm run db:seed"
    );
  }

  if (isHosted && (!process.env.DEMO_ADMIN_EMAIL || !process.env.DEMO_ADMIN_PASSWORD)) {
    throw new Error(
      "En un hosting el seed necesita DEMO_ADMIN_EMAIL y DEMO_ADMIN_PASSWORD para no crear el admin con test1234."
    );
  }

  return { isHosted };
}

/**
 * La barbería demo solo se crea en local o si se pide con SEED_INCLUDE_DEMO=true.
 * En un hosting el seed carga únicamente 2 de Abril.
 */
function shouldSeedDemoSalon(isHosted: boolean) {
  const flag = process.env.SEED_INCLUDE_DEMO?.trim().toLowerCase();

  if (flag) {
    return flag === "true";
  }

  return !isHosted;
}

async function main() {
  const { isHosted } = assertSeedAllowed();
  console.log("Seeding database...");

  const salon = shouldSeedDemoSalon(isHosted) ? await seedSalon() : null;
  const sports = await seedSportsComplex();

  console.log("Seed completed successfully");
  console.log({
    salonSlug: salon?.business.slug ?? "(no creada)",
    sportsSlug: sports.business.slug,
    sportsDashboard: `/business/${sports.business.slug}/dashboard`,
    sportsPublic: `/business/${sports.business.slug}`,
    demoAdminEmail: DEMO_ADMIN_EMAIL,
  });
}

main()
  .catch((error) => {
    console.error("Seed error:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
