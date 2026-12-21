"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CATEGORY_OPTIONS, categoryLabel, type BusinessCategoryValue } from "@/lib/business-categories";
import { PLAN_LABELS, PLANS, type Plan } from "@/lib/plans";
import type { SuperAdminBusiness } from "@/services/super-admin";
import styles from "./page.module.css";

type Notice = { tone: "ok" | "error"; text: string } | null;

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : "No se pudo completar la acción.");
  }

  return payload;
}

const numberFormat = new Intl.NumberFormat("es-AR");

function plural(count: number, one: string, many: string) {
  return `${numberFormat.format(count)} ${count === 1 ? one : many}`;
}

type Props = {
  businesses: SuperAdminBusiness[];
  currentUserEmail: string;
};

export default function SuperAdminClient({ businesses, currentUserEmail }: Props) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>(null);
  const [creating, setCreating] = useState(false);

  async function run(action: () => Promise<string>) {
    setNotice(null);

    try {
      const text = await action();
      setNotice({ tone: "ok", text });
      router.refresh();
      return true;
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Algo salió mal." });
      return false;
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/admin/login");
    router.refresh();
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Super admin</p>
          <h1>Negocios</h1>
          <p className={styles.muted}>
            {currentUserEmail} ·{" "}
            <button type="button" className={styles.linkButton} onClick={logout}>
              Salir
            </button>
          </p>
        </div>
        <button type="button" className={styles.primaryButton} onClick={() => setCreating((value) => !value)}>
          {creating ? "Cerrar" : "Nuevo negocio"}
        </button>
      </header>

      {notice ? (
        <p className={notice.tone === "ok" ? styles.noticeOk : styles.noticeError} role="status">
          {notice.text}
        </p>
      ) : null}

      {creating ? (
        <NewBusinessForm
          onCreate={async (body) => {
            const ok = await run(async () => {
              const payload = await send("/api/superadmin/businesses", "POST", body);
              const business = payload.business as { name: string; slug: string };
              return payload.createdAccount
                ? `Listo: se creó ${business.name} (/${business.slug}) y la cuenta de ${body.admin.email}.`
                : `Listo: se creó ${business.name} (/${business.slug}) para la cuenta existente de ${body.admin.email}.`;
            });

            if (ok) {
              setCreating(false);
            }

            return ok;
          }}
        />
      ) : null}

      <section className={styles.list}>
        {businesses.length === 0 ? <p className={styles.muted}>Todavía no hay negocios.</p> : null}
        {businesses.map((business) => (
          <BusinessCard key={business.id} business={business} run={run} />
        ))}
      </section>
    </main>
  );
}

type CreateBody = {
  business: { name: string; slug: string; category: BusinessCategoryValue; plan: Plan };
  admin: { name: string; email: string; password: string };
};

function NewBusinessForm({ onCreate }: { onCreate: (body: CreateBody) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState<BusinessCategoryValue>("SPORTS");
  const [plan, setPlan] = useState<Plan>("BASE");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    await onCreate({
      business: { name, slug, category, plan },
      admin: { name: adminName, email: adminEmail, password: adminPassword },
    });
    setSaving(false);
  }

  return (
    <form className={styles.card} onSubmit={handleSubmit}>
      <h2>Nuevo negocio</h2>
      <div className={styles.formGrid}>
        <label>
          <span>Nombre</span>
          <input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} />
        </label>
        <label>
          <span>Dirección (opcional)</span>
          <input
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            placeholder="se arma sola con el nombre"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
          />
        </label>
        <label>
          <span>Rubro</span>
          <select value={category} onChange={(event) => setCategory(event.target.value as BusinessCategoryValue)}>
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.field}>
          <span>Plan</span>
          <div className={styles.segmented}>
            {PLANS.map((option) => (
              <button
                key={option}
                type="button"
                className={option === plan ? styles.segmentActive : styles.segment}
                onClick={() => setPlan(option)}
              >
                {PLAN_LABELS[option]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <h3>Admin del negocio</h3>
      <div className={styles.formGrid}>
        <label>
          <span>Nombre</span>
          <input value={adminName} onChange={(event) => setAdminName(event.target.value)} required minLength={2} />
        </label>
        <label>
          <span>Email</span>
          <input type="email" value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} required />
        </label>
        <label>
          <span>Contraseña</span>
          <input
            type="text"
            value={adminPassword}
            onChange={(event) => setAdminPassword(event.target.value)}
            minLength={8}
            autoComplete="new-password"
            placeholder="mínimo 8 caracteres"
          />
        </label>
      </div>
      <p className={styles.hint}>
        Si el email ya tiene cuenta, se usa esa cuenta y la contraseña queda como está. El negocio arranca sin
        canchas ni servicios cargados.
      </p>
      <div className={styles.actions}>
        <button type="submit" className={styles.primaryButton} disabled={saving}>
          {saving ? "Creando..." : "Crear negocio"}
        </button>
      </div>
    </form>
  );
}

type RunFn = (action: () => Promise<string>) => Promise<boolean>;

function BusinessCard({ business, run }: { business: SuperAdminBusiness; run: RunFn }) {
  const [pendingPlan, setPendingPlan] = useState<Plan | null>(null);
  const [pendingStatus, setPendingStatus] = useState(false);
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const slug = business.slug ?? "";

  async function changePlan(plan: Plan) {
    setBusy(true);
    const ok = await run(async () => {
      const result = await send(`/api/superadmin/businesses/${slug}`, "PATCH", { plan });
      const extra: string[] = [];

      if (Number(result.confirmedAppointments) > 0) {
        extra.push(`${result.confirmedAppointments} turnos pendientes quedaron confirmados`);
      }

      if (Number(result.skippedNotifications) > 0) {
        extra.push(`${result.skippedNotifications} avisos de WhatsApp se dieron de baja`);
      }

      return `${business.name} ahora es ${PLAN_LABELS[plan]}${extra.length ? ` (${extra.join("; ")})` : ""}.`;
    });
    setBusy(false);

    if (ok) {
      setPendingPlan(null);
    }
  }

  const suspended = Boolean(business.suspendedAt);

  async function toggleSuspended() {
    setBusy(true);
    const ok = await run(async () => {
      await send(`/api/superadmin/businesses/${slug}/status`, "PATCH", { suspended: !suspended });
      return suspended
        ? `${business.name} quedó activo otra vez: panel, reservas y WhatsApp como estaban.`
        : `${business.name} quedó suspendido. No se borró nada; podés reactivarlo cuando quieras.`;
    });
    setBusy(false);

    if (ok) {
      setPendingStatus(false);
    }
  }

  const { counts } = business;

  return (
    <article className={suspended ? `${styles.card} ${styles.cardSuspended}` : styles.card}>
      <div className={styles.cardTop}>
        <div>
          <h2>
            {business.name}
            {suspended ? <span className={styles.suspendedBadge}>Suspendido</span> : null}
          </h2>
          <p className={styles.muted}>
            /{slug} · {categoryLabel(business.category)}
            {business.suspendedAt
              ? ` · desde el ${new Date(business.suspendedAt).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}`
              : ""}
          </p>
        </div>
        <div className={styles.segmented} aria-label="Plan">
          {PLANS.map((option) => (
            <button
              key={option}
              type="button"
              disabled={busy}
              className={option === business.plan ? styles.segmentActive : styles.segment}
              onClick={() => setPendingPlan(option === business.plan ? null : option)}
            >
              {PLAN_LABELS[option]}
            </button>
          ))}
        </div>
      </div>

      {pendingPlan ? (
        <div className={styles.confirmRow}>
          <span>
            ¿Pasar {business.name} a {PLAN_LABELS[pendingPlan]}?
            {pendingPlan === "BASE" ? " Se apagan Estadísticas, Finanzas y la confirmación por WhatsApp." : ""}
          </span>
          <button type="button" className={styles.primaryButton} disabled={busy} onClick={() => changePlan(pendingPlan)}>
            Confirmar
          </button>
          <button type="button" className={styles.ghostButton} onClick={() => setPendingPlan(null)}>
            Cancelar
          </button>
        </div>
      ) : null}

      {pendingStatus ? (
        <div className={styles.confirmRow}>
          <span>
            {suspended
              ? `¿Reactivar ${business.name}? Vuelven el panel, las reservas online, los torneos y los WhatsApp.`
              : `¿Suspender ${business.name}? Sus admins no van a poder entrar, la página pública y los torneos muestran "Servicio no disponible" y no sale ningún WhatsApp. No se borra nada.`}
          </span>
          <button
            type="button"
            className={suspended ? styles.primaryButton : styles.dangerButton}
            disabled={busy}
            onClick={toggleSuspended}
          >
            {suspended ? "Reactivar" : "Suspender"}
          </button>
          <button type="button" className={styles.ghostButton} onClick={() => setPendingStatus(false)}>
            Cancelar
          </button>
        </div>
      ) : null}

      <p className={styles.meta}>
        {counts.resources === 0 && counts.services === 0
          ? "Sin canchas ni servicios cargados"
          : `${plural(counts.resources, "cancha o recurso", "canchas o recursos")} · ${plural(counts.services, "servicio", "servicios")}`}{" "}
        · {plural(counts.appointments, "turno", "turnos")}
        {slug ? (
          <>
            {" · "}
            <Link href={`/business/${slug}/dashboard`}>Abrir panel</Link>
            {" · "}
            <Link href={`/business/${slug}`} target="_blank">
              Página pública
            </Link>
          </>
        ) : null}
      </p>

      <ul className={styles.admins}>
        {business.admins.map((admin) => (
          <AdminRow key={admin.id} slug={slug} admin={admin} run={run} />
        ))}
      </ul>

      <BrandingRow business={business} run={run} />

      {!pendingStatus ? (
        <button
          type="button"
          className={suspended ? styles.linkButton : styles.dangerLink}
          onClick={() => setPendingStatus(true)}
        >
          {suspended ? "Reactivar negocio" : "Suspender negocio"}
        </button>
      ) : null}

      {addingAdmin ? (
        <AddAdminForm
          onCancel={() => setAddingAdmin(false)}
          onSubmit={async (body) => {
            const ok = await run(async () => {
              const result = await send(`/api/superadmin/businesses/${slug}/admins`, "POST", body);
              return result.createdAccount
                ? `Se creó la cuenta de ${body.email} con acceso a ${business.name}.`
                : `${body.email} ya tenía cuenta: ahora también administra ${business.name}.`;
            });

            if (ok) {
              setAddingAdmin(false);
            }
          }}
        />
      ) : (
        <button type="button" className={styles.linkButton} onClick={() => setAddingAdmin(true)}>
          + Agregar admin
        </button>
      )}
    </article>
  );
}

/** Logo y portada del negocio: rutas /brand/... del repo o URLs https. */
function BrandingRow({ business, run }: { business: SuperAdminBusiness; run: RunFn }) {
  const [editing, setEditing] = useState(false);
  const [logoUrl, setLogoUrl] = useState(business.logoUrl ?? "");
  const [coverImageUrl, setCoverImageUrl] = useState(business.coverImageUrl ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const ok = await run(async () => {
      await send(`/api/superadmin/businesses/${business.slug}/branding`, "PATCH", { logoUrl, coverImageUrl });
      return `Imagen de ${business.name} guardada.`;
    });
    setSaving(false);

    if (ok) {
      setEditing(false);
    }
  }

  if (!editing) {
    return (
      <p className={styles.meta}>
        Logo: {business.logoUrl ?? "sin logo"} · Portada: {business.coverImageUrl ?? "genérica"}{" "}
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => {
            setLogoUrl(business.logoUrl ?? "");
            setCoverImageUrl(business.coverImageUrl ?? "");
            setEditing(true);
          }}
        >
          Cambiar imagen
        </button>
      </p>
    );
  }

  return (
    <form className={styles.addAdmin} onSubmit={handleSubmit}>
      <input value={logoUrl} onChange={(event) => setLogoUrl(event.target.value)} placeholder="Logo: /brand/... o https://..." />
      <input
        value={coverImageUrl}
        onChange={(event) => setCoverImageUrl(event.target.value)}
        placeholder="Portada: /brand/... o https://..."
      />
      <button type="submit" className={styles.primaryButton} disabled={saving}>
        Guardar
      </button>
      <button type="button" className={styles.ghostButton} onClick={() => setEditing(false)}>
        Cancelar
      </button>
    </form>
  );
}

type AdminSummary = SuperAdminBusiness["admins"][number];

function AdminRow({ slug, admin, run }: { slug: string; admin: AdminSummary; run: RunFn }) {
  const [mode, setMode] = useState<"idle" | "password" | "remove">("idle");
  const [password, setPassword] = useState("");

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await run(async () => {
      await send(`/api/superadmin/users/${admin.id}/password`, "PUT", { password });
      return `Contraseña de ${admin.email} actualizada. Se cerraron sus sesiones abiertas.`;
    });

    if (ok) {
      setPassword("");
      setMode("idle");
    }
  }

  async function remove() {
    const ok = await run(async () => {
      await send(`/api/superadmin/businesses/${slug}/admins/${admin.id}`, "DELETE");
      return `${admin.email} ya no administra este negocio.`;
    });

    if (ok) {
      setMode("idle");
    }
  }

  return (
    <li className={styles.adminRow}>
      <div className={styles.adminInfo}>
        <strong>{admin.name}</strong>
        <span className={styles.muted}>{admin.email}</span>
        <span className={styles.badge}>{admin.role === "OWNER" ? "Dueño" : "Admin"}</span>
      </div>

      {mode === "idle" ? (
        <div className={styles.adminActions}>
          <button type="button" className={styles.linkButton} onClick={() => setMode("password")}>
            Contraseña
          </button>
          {admin.role === "ADMIN" ? (
            <button type="button" className={styles.linkButton} onClick={() => setMode("remove")}>
              Quitar
            </button>
          ) : null}
        </div>
      ) : null}

      {mode === "password" ? (
        <form className={styles.inlineForm} onSubmit={savePassword}>
          <input
            type="text"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Nueva contraseña"
            minLength={8}
            autoComplete="new-password"
            required
            autoFocus
          />
          <button type="submit" className={styles.primaryButton}>
            Guardar
          </button>
          <button type="button" className={styles.ghostButton} onClick={() => setMode("idle")}>
            Cancelar
          </button>
        </form>
      ) : null}

      {mode === "remove" ? (
        <div className={styles.inlineForm}>
          <span>¿Quitarle el acceso?</span>
          <button type="button" className={styles.primaryButton} onClick={remove}>
            Quitar
          </button>
          <button type="button" className={styles.ghostButton} onClick={() => setMode("idle")}>
            Cancelar
          </button>
        </div>
      ) : null}
    </li>
  );
}

type AdminBody = { name: string; email: string; password: string };

function AddAdminForm({ onSubmit, onCancel }: { onSubmit: (body: AdminBody) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    await onSubmit({ name, email, password });
    setSaving(false);
  }

  return (
    <form className={styles.addAdmin} onSubmit={handleSubmit}>
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nombre" required minLength={2} />
      <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Email" required />
      <input
        type="text"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Contraseña (si es cuenta nueva)"
        minLength={8}
        autoComplete="new-password"
      />
      <button type="submit" className={styles.primaryButton} disabled={saving}>
        Agregar
      </button>
      <button type="button" className={styles.ghostButton} onClick={onCancel}>
        Cancelar
      </button>
    </form>
  );
}
