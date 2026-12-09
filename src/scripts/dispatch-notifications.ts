import { prisma } from "../lib/prisma";
import { dispatchDueNotifications } from "../services/whatsapp-notifications";

async function main() {
  const summary = await dispatchDueNotifications();
  console.log(`WhatsApp dispatch (${summary.mode}):`, JSON.stringify(summary));
}

main()
  .finally(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
