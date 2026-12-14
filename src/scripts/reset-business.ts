import { prisma } from "../lib/prisma";
import { previewBusinessReset, resetBusinessActivity } from "../services/business-reset";

/**
 * Deja un negocio en cero para entregarlo: borra turnos, clientes, gastos y
 * avisos de WhatsApp. Conserva el negocio, su plan, canchas, precios,
 * horarios, días especiales y usuarios.
 *
 *   npm run business:reset -- 2-de-abril              # solo muestra qué borraría
 *   npm run business:reset -- 2-de-abril --confirmar  # borra de verdad
 *
 * Usa el DATABASE_URL del entorno.
 */
async function main() {
  const args = process.argv.slice(2);
  const confirm = args.includes("--confirmar");
  const slug = args.find((arg) => !arg.startsWith("--"));

  if (!slug) {
    throw new Error("Uso: npm run business:reset -- <slug> [--confirmar]");
  }

  const preview = await previewBusinessReset(slug);
  if (preview.status === "business_not_found") {
    throw new Error(`No existe un negocio con slug "${slug}".`);
  }

  const { business, toDelete, toKeep } = preview;
  console.log(`Negocio: ${business.name} (${business.slug}), plan ${business.plan}, dueño ${business.ownerEmail}`);
  console.log("");
  console.log("Se borra:");
  console.log(`  Turnos:              ${toDelete.appointments}`);
  console.log(`  Clientes:            ${toDelete.customers}`);
  console.log(`  Gastos:              ${toDelete.expenses}`);
  console.log(`  Avisos de WhatsApp:  ${toDelete.notifications}`);
  console.log("");
  console.log("Queda igual:");
  console.log(`  Canchas:             ${toKeep.courts}`);
  console.log(`  Servicios y precios: ${toKeep.services}`);
  console.log(`  Horarios semanales:  ${toKeep.weeklySchedules}`);
  console.log(`  Días especiales:     ${toKeep.specialDays}`);
  console.log(`  Admins extra:        ${toKeep.extraAdmins} (más el dueño)`);
  console.log("  Plan, usuarios y contraseñas.");
  console.log("");

  if (!confirm) {
    console.log("Modo prueba: no se borró nada.");
    console.log(`Para borrar de verdad: npm run business:reset -- ${slug} --confirmar`);
    return;
  }

  const deleted = await resetBusinessActivity(business.id);
  console.log(
    `Listo. Borrados: ${deleted.appointments} turnos, ${deleted.customers} clientes, ` +
      `${deleted.expenses} gastos y ${deleted.notifications} avisos de WhatsApp.`
  );
}

main()
  .finally(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
