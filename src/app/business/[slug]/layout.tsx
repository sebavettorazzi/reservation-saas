import type { Metadata } from "next";
import { getSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import styles from "./suspended.module.css";

type LayoutProps = {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
};

async function findSuspended(slug: string) {
  return prisma.business.findFirst({
    where: { slug, suspendedAt: { not: null } },
    select: { name: true, logoUrl: true },
  });
}

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { slug } = await params;
  const suspended = await findSuspended(slug).catch(() => null);
  if (!suspended || (await getSuperAdmin().catch(() => null))) return {};
  return suspended ? { title: `${suspended.name} · Servicio no disponible`, robots: { index: false } } : {};
}

/**
 * Si el negocio está suspendido desde /superadmin, la página pública, los
 * torneos y el panel muestran solo un aviso. El super admin sigue viendo todo.
 */
export default async function BusinessLayout({ children, params }: LayoutProps) {
  const { slug } = await params;
  const suspended = await findSuspended(slug);

  if (!suspended || (await getSuperAdmin().catch(() => null))) {
    return children;
  }

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        {suspended.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- logo propio de cada negocio (ruta o URL)
          <img className={styles.logo} src={suspended.logoUrl} alt="" />
        )}
        <p className={styles.eyebrow}>{suspended.name}</p>
        <h1>Servicio no disponible</h1>
        <p>Por el momento no se pueden hacer reservas online. Comunicate directamente con el complejo.</p>
      </section>
    </main>
  );
}
