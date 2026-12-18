"use client";

import { FormEvent, useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./page.module.css";

/**
 * Negocio del que se viene, para mostrar su logo: `?negocio=<slug>` o el
 * `next` al que vuelve después de ingresar (`/business/<slug>/...`).
 */
function businessSlugFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const explicit = params.get("negocio");
  const fromNext = params.get("next")?.match(/^\/business\/([a-z0-9-]+)/)?.[1];
  const slug = explicit ?? fromNext ?? null;
  return slug && /^[a-z0-9-]+$/.test(slug) ? slug : null;
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    const slug = businessSlugFromUrl();

    if (!slug) {
      return;
    }

    let cancelled = false;
    fetch(`/api/businesses/slug/${slug}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((business: { logoUrl?: string | null } | null) => {
        if (!cancelled && business?.logoUrl) {
          setLogoUrl(business.logoUrl);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const payload = (await response.json()) as { error?: string; redirectTo?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? "No se pudo iniciar sesión.");
      }

      const next = new URLSearchParams(window.location.search).get("next");
      const redirectTo =
        next?.startsWith("/business/") || next === "/superadmin" || next === "/admin" ? next : payload.redirectTo ?? "/";
      router.replace(redirectTo);
      router.refresh();
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "No se pudo iniciar sesión.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      className={`${styles.page} ${logoUrl ? styles.pageWithLogo : ""}`}
      style={logoUrl ? ({ "--business-logo": `url("${logoUrl}")` } as CSSProperties) : undefined}
    >
      <form className={styles.panel} onSubmit={handleSubmit}>
        <p>Administración</p>
        <h1>Ingresar al panel</h1>
        <label>
          <span>Email</span>
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label>
          <span>Contraseña</span>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        {error && <div className={styles.error}>{error}</div>}
        <button type="submit" disabled={loading}>
          {loading ? "Ingresando..." : "Ingresar"}
        </button>
        <p className={styles.switch}>
          ¿Todavía no tenés cuenta? <Link href="/admin/signup">Crear negocio</Link>
        </p>
        <Link className={styles.link} href="/admin/forgot-password">
          ¿Olvidaste tu contraseña?
        </Link>
      </form>
    </main>
  );
}
