/**
 * Subdominio por negocio: con ROOT_DOMAIN=femori.ar, tresdetres.femori.ar abre
 * la página pública del negocio sin que cambie la URL. Funciones puras para que
 * el proxy (src/proxy.ts) y los tests las usen igual.
 *
 * - ROOT_DOMAIN: dominio raíz (sin https ni barra). Sin esta variable no se
 *   reescribe nada y la app sigue como siempre (onrender, localhost).
 * - SUBDOMAIN_ALIASES: subdominios cortos que no coinciden con el slug, por
 *   ejemplo "2deabril:2-de-abril,tresdetres:tres-de-tres". Si un subdominio no
 *   tiene alias se usa tal cual como slug.
 */

/** Subdominios que son de la app (o de la futura web), nunca de un negocio. */
const RESERVED_SUBDOMAINS = new Set(["www", "app", "admin", "api", "mail"]);

/** Paths que se sirven igual en cualquier dominio (panel, API, archivos). */
const SHARED_PREFIXES = ["/api", "/_next", "/admin", "/business", "/superadmin", "/marcador", "/booking", "/brand"];

export function parseSubdomainAliases(raw: string | undefined) {
  const aliases = new Map<string, string>();

  for (const entry of (raw ?? "").split(",")) {
    const [alias, slug] = entry.split(":").map((part) => part?.trim().toLowerCase());

    if (alias && slug) {
      aliases.set(alias, slug);
    }
  }

  return aliases;
}

function normalizeHost(host: string) {
  return host.trim().toLowerCase().split(":")[0].replace(/\.$/, "");
}

/** El slug del negocio para un Host, o null si no es un subdominio de negocio. */
export function resolveTenantSlug(host: string | null, rootDomain: string | undefined, aliases: Map<string, string>) {
  const root = rootDomain ? normalizeHost(rootDomain) : "";

  if (!host || !root) {
    return null;
  }

  const hostname = normalizeHost(host);

  if (!hostname.endsWith(`.${root}`)) {
    return null;
  }

  const subdomain = hostname.slice(0, -(root.length + 1));

  // Solo un nivel (x.femori.ar) y con forma de slug.
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(subdomain) || RESERVED_SUBDOMAINS.has(subdomain)) {
    return null;
  }

  return aliases.get(subdomain) ?? subdomain;
}

/** A qué ruta interna reescribir un path pedido en el subdominio, o null si va tal cual. */
export function tenantRewritePath(pathname: string, slug: string) {
  const base = `/business/${encodeURIComponent(slug)}`;

  // 2deabril.femori.ar/admin es el panel de ese negocio (pide login si hace falta).
  if (pathname === "/admin" || pathname === "/admin/") {
    return `${base}/dashboard`;
  }

  const isShared = SHARED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const lastSegment = pathname.split("/").pop() ?? "";

  // Archivos de public/ (favicon.ico, robots.txt, imágenes) quedan como están.
  if (isShared || lastSegment.includes(".")) {
    return null;
  }

  return pathname === "/" ? base : `${base}${pathname}`;
}

/**
 * La raíz de app.femori.ar es el panel: manda al login en vez de mostrar la
 * web de ventas, que vive en femori.ar. Devuelve el path al que redirigir, o null.
 */
export function appHostRedirectPath(host: string | null, rootDomain: string | undefined, pathname: string) {
  const root = rootDomain ? normalizeHost(rootDomain) : "";

  if (!host || !root || pathname !== "/") {
    return null;
  }

  return normalizeHost(host) === `app.${root}` ? "/admin/login" : null;
}
