import { NextResponse, type NextRequest } from "next/server";
import { parseSubdomainAliases, resolveTenantSlug, tenantRewritePath } from "@/lib/tenant-host";

/**
 * tresdetres.femori.ar/ muestra /business/tres-de-tres sin cambiar la URL.
 * Ver src/lib/tenant-host.ts y docs/DOMAIN.md.
 */
export function proxy(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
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
