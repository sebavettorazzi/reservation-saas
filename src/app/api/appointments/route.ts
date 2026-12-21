import { after, NextResponse } from "next/server";
import { hasFeature } from "@/lib/plans";
import { getClientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CreateAppointmentSchema } from "@/contracts/appointment.contract";
import { getAvailableSlots } from "@/services/availability-engine";
import { notifyOwner } from "@/services/whatsapp-notifications";

const CONFIRMATION_WINDOW_MS = 3 * 60 * 60 * 1000;

export async function POST(req: Request) {
  try {
    const limit = rateLimit(`booking:ip:${getClientIp(req)}`, 20, 10 * 60 * 1000);

    if (!limit.allowed) {
      return tooManyRequests(limit.retryAfterSeconds, "Demasiadas reservas seguidas. Probá de nuevo en unos minutos.");
    }

    const body = await req.json();
    const parsed = CreateAppointmentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid booking payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const {
      businessId,
      serviceId,
      staffId,
      start,
      end,
      customer: customerInput,
    } = parsed.data;

    const startDate = new Date(start);
    const endDate = new Date(end);

    if (startDate >= endDate) {
      return NextResponse.json(
        { error: "Invalid appointment range" },
        { status: 400 }
      );
    }

    const service = await prisma.service.findFirst({
      where: {
        id: serviceId,
        businessId,
      },
      include: {
        business: { select: { plan: true, name: true, suspendedAt: true } },
      },
    });

    if (!service) {
      return NextResponse.json(
        { error: "Service not found for this business" },
        { status: 404 }
      );
    }

    if (service.business.suspendedAt) {
      return NextResponse.json(
        { error: "Este negocio no está tomando reservas online por el momento." },
        { status: 403 }
      );
    }

    const slots = await getAvailableSlots(businessId, serviceId, startDate);
    const selectedSlot = slots.find(
      (slot) =>
        slot.start.toISOString() === start &&
        slot.end.toISOString() === end
    );

    if (!selectedSlot) {
      return NextResponse.json(
        { error: "Selected slot is no longer available" },
        { status: 409 }
      );
    }

    const assignedStaffId = staffId ?? selectedSlot.bestStaffId;

    if (!assignedStaffId) {
      return NextResponse.json(
        { error: "No staff is available for this slot" },
        { status: 409 }
      );
    }

    const staffIsAvailable = selectedSlot.availableStaff.some(
      (member) => member.id === assignedStaffId
    );

    if (!staffIsAvailable) {
      return NextResponse.json(
        { error: "Selected staff is not available for this slot" },
        { status: 409 }
      );
    }

    const conflict = await prisma.appointment.findFirst({
      where: {
        staffId: assignedStaffId,
        status: { not: "CANCELLED" },
        startTime: { lt: endDate },
        endTime: { gt: startDate },
      },
    });

    if (conflict) {
      return NextResponse.json(
        { error: "Slot already booked" },
        { status: 409 }
      );
    }

    const existingCustomer =
      (customerInput.email
        ? await prisma.customer.findFirst({
            where: {
              businessId,
              email: customerInput.email,
            },
          })
        : null) ??
      (customerInput.phone
        ? await prisma.customer.findFirst({
            where: {
              businessId,
              phone: customerInput.phone,
            },
          })
        : null);

    const customer = existingCustomer
      ? await prisma.customer.update({
          where: { id: existingCustomer.id },
          data: {
            name: customerInput.name,
            email: customerInput.email,
            phone: customerInput.phone,
          },
        })
      : await prisma.customer.create({
          data: {
            businessId,
            name: customerInput.name,
            email: customerInput.email,
            phone: customerInput.phone,
          },
        });

    const confirmationAt = new Date(startDate.getTime() - CONFIRMATION_WINDOW_MS);
    const requiresConfirmation =
      hasFeature(service.business.plan, "whatsappConfirmation") && confirmationAt > new Date();
    const appointment = await prisma.appointment.create({
      data: {
        businessId,
        serviceId,
        customerId: customer.id,
        staffId: assignedStaffId,
        startTime: startDate,
        endTime: endDate,
        status: requiresConfirmation ? "PENDING" : "CONFIRMED",
        priceSnapshot: service.price,
      },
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

    if (requiresConfirmation && customer.phone) {
      const formattedDate = startDate.toLocaleDateString("es-AR", {
        dateStyle: "full",
        timeZone: "America/Argentina/Cordoba",
      });
      const formattedTime = startDate.toLocaleTimeString("es-AR", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "America/Argentina/Cordoba",
      });
      const formattedStart = `el ${formattedDate} a las ${formattedTime} hs`;
      await prisma.notification.create({
        data: {
          businessId,
          appointmentId: appointment.id,
          recipient: customer.phone,
          body: `Hola ${customer.name}, tu reserva en ${service.business.name} es ${formattedStart}. Responde SI para confirmarla.`,
          status: "PENDING",
          scheduledAt: confirmationAt,
        },
      });
    }

    // Aviso al dueño por WhatsApp (Premium, si cargó su número), después de responder.
    after(() => notifyOwner(appointment.id, "OWNER_NEW_BOOKING"));

    return NextResponse.json(appointment, { status: 201 });
  } catch (error) {
    console.error("Appointments error:", error);

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { error: "Slot already booked" },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
