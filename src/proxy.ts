import { NextResponse, type NextRequest } from "next/server";
import { appHostRedirectPath, parseSubdomainAliases, resolveTenantSlug, tenantRewritePath } from "@/lib/tenant-host";

/**
 * tresdetres.femori.ar/ muestra /business/tres-de-tres sin cambiar la URL, y
 * app.femori.ar/ manda al login del panel (femori.ar/ es la web de ventas).
 * Ver src/lib/tenant-host.ts y docs/DOMAIN.md.
 */
export function proxy(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const appRedirect = appHostRedirectPath(host, process.env.ROOT_DOMAIN, request.nextUrl.pathname);

  if (appRedirect) {
    const url = request.nextUrl.clone();
    url.pathname = appRedirect;
    return NextResponse.redirect(url);
  }

  const slug = resolveTenantSlug(host, process.env.ROOT_DOMAIN, parseSubdomainAliases(process.env.SUBDOMAIN_ALIASES));

  if (!slug) {
    return NextResponse.next();
  }

  const target = tenantRewritePath(request.nextUrl.pathname, slug);

  if (!target) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = target;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico).*)"],
};
