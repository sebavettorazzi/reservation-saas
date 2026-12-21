import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, getOwnedBusiness, isSuspendedAdmin } from "@/lib/auth";
import { parseSubdomainAliases, resolveTenantSlug } from "@/lib/tenant-host";
import PremiumDashboardClient from "../premium/PremiumDashboardClient";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function BusinessDashboardPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  // ?tab=...&torneo=... : al recargar se vuelve a la misma pestaña y torneo.
  const query = await searchParams;
  const tab = typeof query.tab === "string" ? query.tab : null;
  const tournamentId = typeof query.torneo === "string" ? query.torneo : null;
  const user = await getCurrentUser();
  const business = user ? await getOwnedBusiness(user, slug) : null;

  if (!business && user && (await isSuspendedAdmin(user, slug))) {
    // Negocio suspendido: el layout ya muestra "Servicio no disponible".
    return null;
  }

  if (!business) {
    // En el subdominio del negocio (2deabril.femori.ar/admin) se vuelve a /admin.
    const requestHeaders = await headers();
    const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
    const onTenantHost =
      resolveTenantSlug(host, process.env.ROOT_DOMAIN, parseSubdomainAliases(process.env.SUBDOMAIN_ALIASES)) === slug;
    const next = onTenantHost ? "/admin" : `/business/${slug}/dashboard`;
    redirect(`/admin/login?next=${encodeURIComponent(next)}&negocio=${encodeURIComponent(slug)}`);
  }

  // El plan se lee de la base en cada carga: cambiarlo no requiere deploy.
  return (
    <PremiumDashboardClient
      slug={slug}
      plan={business.plan}
      upgradeUrl={process.env.PREMIUM_UPGRADE_URL?.trim() || null}
      initialTab={tab}
      initialTournamentId={tournamentId}
    />
  );
}
