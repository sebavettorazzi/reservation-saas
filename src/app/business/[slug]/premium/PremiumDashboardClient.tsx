"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import OwnerAlertsCard from "./OwnerAlertsCard";
import TournamentsPanel from "./TournamentsPanel";
import BusinessDashboardClient, { type DashboardTab } from "../dashboard/BusinessDashboardClient";
import { hasFeature, type Plan } from "@/lib/plans";
import { setUrlQuery } from "@/lib/url-query";
import styles from "./page.module.css";

type PremiumMetric = {
  monthlyRevenue: number;
  todayRevenue: number;
  monthlyExpenseTotal: number;
  todayExpenseTotal: number;
  netRevenue: number;
  averageTicket: number;
  reservationsThisMonth: number;
  reservationsToday: number;
  averageReservationsPerCourt: number;
  topService: {
    serviceId: string;
    name: string;
    revenue: number;
    reservations: number;
  } | null;
  topCourt: {
    staffId: string;
    name: string;
    reservations: number;
    revenue: number;
  } | null;
};

type PremiumPayload = {
  business: {
    id: string;
    name: string;
    slug: string | null;
    plan: "BASE" | "PREMIUM";
    category: "GENERAL" | "SALON" | "SPORTS" | "DENTAL" | "BEAUTY";
    tagline: string | null;
    ownerAlertPhone: string | null;
    _count: {
      staff: number;
      services: number;
      appointments: number;
    };
  };
  premiumUnlocked: boolean;
  period?: {
    start: string;
    end: string;
    months: number | null;
    mode: "preset" | "custom";
  };
  metrics: PremiumMetric | null;
  revenueByService: Array<{
    serviceId: string;
    name: string;
    revenue: number;
    reservations: number;
  }>;
  revenueByCourt: Array<{
    staffId: string;
    name: string;
    reservations: number;
    revenue: number;
  }>;
  recentExpenses: Array<{
    id: string;
    title: string;
    category: string | null;
    amount: number;
    notes: string | null;
    expenseDate: string;
    createdAt: string;
  }>;
  expenseByCategory: Array<{
    category: string;
    total: number;
    count: number;
  }>;
  recentNotifications: Array<{
    id: string;
    kind: "CUSTOMER_CONFIRMATION" | "OWNER_NEW_BOOKING" | "OWNER_CONFIRMED" | "OWNER_CANCELLED";
    recipient: string;
    body: string;
    status: "PENDING" | "SENDING" | "SIMULATED" | "SENT" | "FAILED" | "SKIPPED";
    lastError: string | null;
    scheduledAt: string;
    sentAt: string | null;
    createdAt: string;
  }>;
};

const NOTIFICATION_STATUS_LABELS: Record<
  PremiumPayload["recentNotifications"][number]["status"],
  string
> = {
  PENDING: "Programado",
  SENDING: "Enviando",
  SIMULATED: "Simulado",
  SENT: "Enviado",
  FAILED: "Falló",
  SKIPPED: "Omitido",
};

const NOTIFICATION_KIND_LABELS: Record<
  PremiumPayload["recentNotifications"][number]["kind"],
  string
> = {
  CUSTOMER_CONFIRMATION: "Al cliente",
  OWNER_NEW_BOOKING: "Al dueño · Reserva nueva",
  OWNER_CONFIRMED: "Al dueño · Confirmado",
  OWNER_CANCELLED: "Al dueño · Cancelado",
};

type ExpenseForm = {
  title: string;
  category: string;
  amount: string;
  expenseDate: string;
  notes: string;
};
type PremiumTab = DashboardTab | "analytics" | "finances" | "tournaments";
const PREMIUM_TABS: PremiumTab[] = ["appointments", "hours", "settings", "analytics", "finances", "tournaments"];

const EMPTY_EXPENSE_FORM: ExpenseForm = {
  title: "",
  category: "",
  amount: "",
  expenseDate: new Date().toISOString().slice(0, 10),
  notes: "",
};

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatShortDate(value: string) {
  return new Date(value).toLocaleDateString("es-AR", {
    day: "numeric",
    month: "short",
  });
}

function toDateInput(date: Date) {
  return date.toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Cordoba",
  });
}

async function fetchPremiumDashboard(slug: string, startDate: string, endDate: string) {
  const params = new URLSearchParams({
    start: startDate,
    end: endDate,
  });

  const response = await fetch(
    `/api/businesses/slug/${encodeURIComponent(slug)}/premium?${params.toString()}`
  );

  if (!response.ok) {
    throw new Error("No se pudo cargar el modulo premium");
  }

  return (await response.json()) as PremiumPayload;
}

const PREMIUM_PERKS = [
  {
    title: "Confirmación por WhatsApp",
    text: "Tres horas antes del turno el cliente recibe un mensaje con botones para confirmar o cancelar.",
  },
  {
    title: "Estadísticas",
    text: "Ingresos, ocupación y actividad por cancha y por servicio en el rango de fechas que elijas.",
  },
  {
    title: "Finanzas",
    text: "Registro de gastos, ingresos de turnos confirmados y resultado del período.",
  },
  {
    title: "Torneos",
    text: "Inscripción online por pareja, control de pagos, fixture automático y canchas bloqueadas en la Agenda.",
  },
];

const UPSELL_TITLES = { analytics: "Estadísticas", finances: "Finanzas", tournaments: "Torneos" } as const;

function PremiumUpsell({
  view,
  upgradeUrl,
}: {
  view: keyof typeof UPSELL_TITLES;
  upgradeUrl: string | null;
}) {
  return (
    <div className={styles.page}>
      <div className={styles.lockedShell}>
        <p className={styles.eyebrow}>
          <span aria-hidden="true">🔒 </span>Plan Premium
        </p>
        <h1>{UPSELL_TITLES[view]} es parte de Premium</h1>
        <p className={styles.lead}>
          Tu negocio está en plan Base. Pasate a Premium para sumar:
        </p>
        <ul className={styles.upsellList}>
          {PREMIUM_PERKS.map((perk) => (
            <li key={perk.title}>
              <strong>{perk.title}</strong>
              <span>{perk.text}</span>
            </li>
          ))}
        </ul>
        {upgradeUrl ? (
          <a href={upgradeUrl} className={styles.primaryButton} target="_blank" rel="noreferrer">
            Pasate a Premium
          </a>
        ) : (
          <p className={styles.upsellNote}>
            Para pasarte a Premium, pedíselo a quien te dio acceso al sistema. El cambio es al instante.
          </p>
        )}
      </div>
    </div>
  );
}

function PremiumAnalyticsContent({
  slug,
  view,
  upgradeUrl,
}: {
  slug: string;
  view: "analytics" | "finances";
  upgradeUrl: string | null;
}) {
  const todayInput = toDateInput(new Date());
  const [startDate, setStartDate] = useState(toDateInput(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)));
  const [endDate, setEndDate] = useState(todayInput);
  const [dashboard, setDashboard] = useState<PremiumPayload | null>(null);
  const [expenseForm, setExpenseForm] = useState<ExpenseForm>(EMPTY_EXPENSE_FORM);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    async function loadDashboard() {
      try {
        setLoading(true);
        setError(null);

        const payload = await fetchPremiumDashboard(slug, startDate, endDate);
        setDashboard(payload);
      } catch (loadError) {
        console.error(loadError);
        setError("No se pudo cargar el modulo premium.");
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, [endDate, slug, startDate]);

  const maxServiceRevenue = useMemo(
    () =>
      dashboard?.revenueByService.reduce(
        (currentMax, service) => Math.max(currentMax, service.revenue),
        0
      ) ?? 0,
    [dashboard]
  );

  const maxCourtRevenue = useMemo(
    () =>
      dashboard?.revenueByCourt.reduce(
        (currentMax, court) => Math.max(currentMax, court.revenue),
        0
      ) ?? 0,
    [dashboard]
  );

  const maxExpenseCategory = useMemo(
    () =>
      dashboard?.expenseByCategory.reduce(
        (currentMax, category) => Math.max(currentMax, category.total),
        0
      ) ?? 0,
    [dashboard]
  );

  async function submitExpense() {
    const amount = Number(expenseForm.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      setExpenseError("Ingresa un monto valido para registrar el gasto.");
      return;
    }

    try {
      setSubmitting(true);
      setExpenseError(null);
      setFeedback(null);

      const response = await fetch(
        `/api/businesses/slug/${encodeURIComponent(slug)}/expenses`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            title: expenseForm.title,
            category: expenseForm.category || undefined,
            amount,
            expenseDate: new Date(`${expenseForm.expenseDate}T12:00:00.000Z`).toISOString(),
            notes: expenseForm.notes || undefined,
          }),
        }
      );

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "No se pudo registrar el gasto");
      }

      setExpenseForm({
        ...EMPTY_EXPENSE_FORM,
        expenseDate: expenseForm.expenseDate,
      });
      setFeedback("Gasto registrado correctamente.");
      const refreshedPayload = await fetchPremiumDashboard(slug, startDate, endDate);
      setDashboard(refreshedPayload);
    } catch (submitError) {
      console.error(submitError);
      setExpenseError(
        submitError instanceof Error
          ? submitError.message
          : "No se pudo registrar el gasto."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className={styles.loadingPage}>Cargando módulo premium...</div>;
  }

  if (error || !dashboard) {
    return (
      <div className={styles.loadingPage}>
        <div className={styles.errorState}>
          <h1>Modulo premium no disponible</h1>
          <p>{error ?? "No se encontro este negocio."}</p>
          <Link href="/" className={styles.secondaryLink}>
            Volver al inicio
          </Link>
        </div>
      </div>
    );
  }

  if (!dashboard.premiumUnlocked || !dashboard.metrics) {
    return <PremiumUpsell view={view} upgradeUrl={upgradeUrl} />;
  }

  const metrics = dashboard.metrics;
  const periodLabel = `${new Date(`${startDate}T12:00:00.000Z`).toLocaleDateString(
    "es-AR"
  )} - ${new Date(`${endDate}T12:00:00.000Z`).toLocaleDateString("es-AR")}`;

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>{dashboard.business.name}</p>
          <h1>{view === "analytics" ? "Estadísticas" : "Finanzas"}</h1>
          <p className={styles.lead}>
            {view === "analytics"
              ? `Rendimiento operativo, ingresos y actividad del complejo. Periodo: ${periodLabel}.`
              : `Registro de egresos, categorias y balance. Periodo: ${periodLabel}.`}
          </p>
        </div>

        <div className={styles.heroActions}>
          <div className={styles.periodControls}>
            <label className={styles.monthPicker}>
              <span>Fecha desde</span>
              <input
                type="date"
                value={startDate}
                onChange={(event) => {
                  if (event.target.value) {
                    setStartDate(event.target.value);
                  }
                }}
              />
            </label>
            <label className={styles.monthPicker}>
              <span>Fecha hasta</span>
              <input
                type="date"
                value={endDate}
                onChange={(event) => {
                  if (event.target.value) {
                    setEndDate(event.target.value);
                  }
                }}
              />
            </label>
          </div>

        </div>
      </header>

      <section className={styles.statsGrid}>
        {view === "analytics" ? (
          <>
            <article className={styles.statCard}>
              <span>Ingresos del periodo</span>
              <strong>{formatCurrency(metrics.monthlyRevenue)}</strong>
              <p>{metrics.reservationsThisMonth} reservas confirmadas.</p>
            </article>

            <article className={styles.statCard}>
              <span>Ticket promedio</span>
              <strong>{formatCurrency(metrics.averageTicket)}</strong>
              <p>Valor promedio por reserva.</p>
            </article>

            <article className={styles.statCard}>
              <span>Hoy · ingresos confirmados</span>
              <strong>{formatCurrency(metrics.todayRevenue)}</strong>
              <p>{metrics.reservationsToday} reservas para hoy.</p>
            </article>

            <article className={styles.statCard}>
              <span>Uso promedio</span>
              <strong>{metrics.averageReservationsPerCourt.toFixed(1)}</strong>
              <p>Reservas promedio por cancha en el periodo.</p>
            </article>
          </>
        ) : (
          <>
            <article className={styles.statCard}>
              <span>Gastos del periodo</span>
              <strong>{formatCurrency(metrics.monthlyExpenseTotal)}</strong>
              <p>{dashboard.recentExpenses.length} gastos recientes registrados.</p>
            </article>

            <article className={styles.statCard}>
              <span>Neto del periodo</span>
              <strong>{formatCurrency(metrics.netRevenue)}</strong>
              <p>Ingresos menos egresos del periodo.</p>
            </article>

            <article className={styles.statCard}>
              <span>Hoy · gastos registrados</span>
              <strong>{formatCurrency(metrics.todayExpenseTotal)}</strong>
              <p>Impacto financiero de la jornada.</p>
            </article>

            <article className={styles.statCard}>
              <span>Categorías</span>
              <strong>{dashboard.expenseByCategory.length}</strong>
              <p>Rubros con egresos en el período.</p>
            </article>
          </>
        )}
      </section>

      <main className={`${styles.layout} ${view === "finances" ? styles.financeLayout : ""}`}>
        {view === "analytics" ? (
          <>
            <section className={styles.mainPanel}>
              <div className={styles.highlightGrid}>
                <div className={styles.highlightCard}>
                  <span>Servicio top</span>
                  <strong>{metrics.topService?.name ?? "Sin datos"}</strong>
                  <p>
                    {metrics.topService
                      ? `${metrics.topService.reservations} reservas · ${formatCurrency(
                          metrics.topService.revenue
                        )}`
                      : "Todavía no hay suficientes datos en el periodo."}
                  </p>
                </div>

                <div className={styles.highlightCard}>
                  <span>Cancha top</span>
                  <strong>{metrics.topCourt?.name ?? "Sin datos"}</strong>
                  <p>
                    {metrics.topCourt
                      ? `${metrics.topCourt.reservations} reservas · ${formatCurrency(
                          metrics.topCourt.revenue
                        )}`
                      : "Todavía no hay suficientes datos en el periodo."}
                  </p>
                </div>
              </div>

              <section className={styles.sectionCard}>
                <div className={styles.sectionHeader}>
                  <div>
                    <p className={styles.sectionEyebrow}>Ingresos</p>
                    <h2>Rendimiento por servicio</h2>
                  </div>
                </div>

                <div className={styles.metricList}>
                  {dashboard.revenueByService.length > 0 ? (
                    dashboard.revenueByService.map((service) => (
                      <div key={service.serviceId} className={styles.metricRow}>
                        <div className={styles.metricCopy}>
                          <strong>{service.name}</strong>
                          <span>{service.reservations} reservas</span>
                        </div>
                        <div className={styles.metricBarShell}>
                          <div
                            className={styles.metricBar}
                            style={{
                              width: `${
                                maxServiceRevenue > 0
                                  ? Math.max((service.revenue / maxServiceRevenue) * 100, 12)
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                        <span className={styles.metricAmount}>
                          {formatCurrency(service.revenue)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className={styles.subtle}>Aún no hay ingresos registrados en este período.</p>
                  )}
                </div>
              </section>

              <section className={styles.sectionCard}>
                <div className={styles.sectionHeader}>
                  <div>
                    <p className={styles.sectionEyebrow}>Operación</p>
                    <h2>Rendimiento por cancha</h2>
                  </div>
                </div>

                <div className={styles.metricList}>
                  {dashboard.revenueByCourt.length > 0 ? (
                    dashboard.revenueByCourt.map((court) => (
                      <div key={court.staffId} className={styles.metricRow}>
                        <div className={styles.metricCopy}>
                          <strong>{court.name}</strong>
                          <span>{court.reservations} reservas</span>
                        </div>
                        <div className={styles.metricBarShell}>
                          <div
                            className={styles.metricBarBlue}
                            style={{
                              width: `${
                                maxCourtRevenue > 0
                                  ? Math.max((court.revenue / maxCourtRevenue) * 100, 12)
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                        <span className={styles.metricAmount}>
                          {formatCurrency(court.revenue)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className={styles.subtle}>Aún no hay uso suficiente para este periodo.</p>
                  )}
                </div>
              </section>
            </section>

            <aside className={styles.sidePanel}>
              <OwnerAlertsCard slug={slug} initialPhone={dashboard.business.ownerAlertPhone} />
              <div className={styles.sideCard}>
                <div className={styles.sectionHeader}>
                  <div>
                    <p className={styles.sectionEyebrow}>WhatsApp</p>
                    <h2>Últimos mensajes</h2>
                  </div>
                </div>
                <div className={styles.expenseList}>
                  {dashboard.recentNotifications.length > 0 ? (
                    dashboard.recentNotifications.map((notification) => (
                      <div key={notification.id} className={styles.expenseCard}>
                        <div>
                          <strong>{notification.recipient}</strong>
                          <span>
                            {NOTIFICATION_KIND_LABELS[notification.kind]} ·{" "}
                            {NOTIFICATION_STATUS_LABELS[notification.status]}
                          </span>
                        </div>
                        <p>{notification.body}</p>
                        {notification.lastError && notification.status !== "SENT" ? (
                          <p className={styles.subtle}>{notification.lastError}</p>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <p className={styles.subtle}>Las reservas Premium van a generar los mensajes aquí.</p>
                  )}
                </div>
              </div>
            </aside>
          </>
        ) : (
          <>
            <section className={styles.mainPanel}>
              <section className={styles.sectionCard}>
                <div className={styles.sectionHeader}>
                  <div>
                    <p className={styles.sectionEyebrow}>Gastos</p>
                    <h2>Registrar egreso</h2>
                  </div>
                </div>

                {expenseError && <p className={styles.error}>{expenseError}</p>}
                {feedback && <p className={styles.feedback}>{feedback}</p>}

                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    <span>Titulo</span>
                    <input
                      value={expenseForm.title}
                      onChange={(event) =>
                        setExpenseForm((current) => ({
                          ...current,
                          title: event.target.value,
                        }))
                      }
                      placeholder="Ej. Mantenimiento de luces"
                    />
                  </label>

                  <label className={styles.field}>
                    <span>Categoria</span>
                    <input
                      value={expenseForm.category}
                      onChange={(event) =>
                        setExpenseForm((current) => ({
                          ...current,
                          category: event.target.value,
                        }))
                      }
                      placeholder="Infraestructura"
                    />
                  </label>

                  <label className={styles.field}>
                    <span>Monto</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={expenseForm.amount}
                      onChange={(event) =>
                        setExpenseForm((current) => ({
                          ...current,
                          amount: event.target.value,
                        }))
                      }
                      placeholder="12000"
                    />
                  </label>

                  <label className={styles.field}>
                    <span>Fecha</span>
                    <input
                      type="date"
                      value={expenseForm.expenseDate}
                      onChange={(event) =>
                        setExpenseForm((current) => ({
                          ...current,
                          expenseDate: event.target.value,
                        }))
                      }
                    />
                  </label>

                  <label className={styles.field}>
                    <span>Notas</span>
                    <textarea
                      value={expenseForm.notes}
                      onChange={(event) =>
                        setExpenseForm((current) => ({
                          ...current,
                          notes: event.target.value,
                        }))
                      }
                      placeholder="Detalle opcional del gasto"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={submitting}
                  onClick={submitExpense}
                >
                  {submitting ? "Guardando..." : "Guardar gasto"}
                </button>
              </section>

              <section className={styles.sectionCard}>
                <div className={styles.sectionHeader}>
                  <div>
                    <p className={styles.sectionEyebrow}>Últimos movimientos</p>
                    <h2>Gastos recientes</h2>
                  </div>
                </div>

                <div className={styles.expenseList}>
                  {dashboard.recentExpenses.length > 0 ? (
                    dashboard.recentExpenses.map((expense) => (
                      <div key={expense.id} className={styles.expenseCard}>
                        <div>
                          <strong>{expense.title}</strong>
                          <span>
                            {expense.category ?? "General"} · {formatShortDate(expense.expenseDate)}
                          </span>
                        </div>
                        <strong>{formatCurrency(expense.amount)}</strong>
                        {expense.notes && <p>{expense.notes}</p>}
                      </div>
                    ))
                  ) : (
                    <p className={styles.subtle}>Sin gastos cargados en este período.</p>
                  )}
                </div>
              </section>
            </section>

            <aside className={styles.sidePanel}>
              <div className={styles.sideCard}>
                <div className={styles.sectionHeader}>
                  <div>
                    <p className={styles.sectionEyebrow}>Categorías</p>
                    <h2>Distribución de egresos</h2>
                  </div>
                </div>

                <div className={styles.metricList}>
                  {dashboard.expenseByCategory.length > 0 ? (
                    dashboard.expenseByCategory.map((category) => (
                      <div key={category.category} className={styles.metricRowCompact}>
                        <div className={styles.metricCopy}>
                          <strong>{category.category}</strong>
                          <span>{category.count} gasto/s</span>
                        </div>
                        <div className={styles.metricBarShell}>
                          <div
                            className={styles.metricBarRed}
                            style={{
                              width: `${
                                maxExpenseCategory > 0
                                  ? Math.max((category.total / maxExpenseCategory) * 100, 12)
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                        <span className={styles.metricAmount}>
                          {formatCurrency(category.total)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className={styles.subtle}>Todavía no hay gastos registrados en este período.</p>
                  )}
                </div>
              </div>
            </aside>
          </>
        )}
      </main>
    </div>
  );
}

/**
 * Panel del negocio, igual para todos los planes. Lo que incluye cada plan sale
 * de `src/lib/plans.ts`: en Base, Estadísticas y Finanzas se ven con candado y
 * una invitación a pasarse a Premium (el servidor tampoco devuelve esos datos).
 */
export default function PremiumDashboardClient({
  slug,
  plan,
  upgradeUrl,
  initialTab = null,
  initialTournamentId = null,
}: {
  slug: string;
  plan: Plan;
  upgradeUrl: string | null;
  /** Pestaña de la dirección (?tab=), para que recargar no vuelva a la Agenda. */
  initialTab?: string | null;
  initialTournamentId?: string | null;
}) {
  const [activeTab, setActiveTabState] = useState<PremiumTab>(
    PREMIUM_TABS.includes(initialTab as PremiumTab) ? (initialTab as PremiumTab) : "appointments"
  );
  const setActiveTab = (tab: PremiumTab) => {
    setActiveTabState(tab);
    setUrlQuery({ tab: tab === "appointments" ? null : tab, ...(tab === "tournaments" ? {} : { torneo: null }) });
  };
  const tabs: { id: PremiumTab; label: string; locked: boolean }[] = [
    { id: "appointments", label: "Agenda", locked: false },
    { id: "hours", label: "Horarios", locked: false },
    { id: "settings", label: "Configuración", locked: false },
    { id: "analytics", label: "Estadísticas", locked: !hasFeature(plan, "analytics") },
    { id: "finances", label: "Finanzas", locked: !hasFeature(plan, "finances") },
    { id: "tournaments", label: "Torneos", locked: !hasFeature(plan, "tournaments") },
  ];
  const activeLocked = tabs.find((tab) => tab.id === activeTab)?.locked ?? false;

  return (
    <>
      <nav className={styles.dashboardTabs} aria-label="Secciones del negocio">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-current={activeTab === tab.id ? "page" : undefined}
            className={activeTab === tab.id ? styles.dashboardTabActive : styles.dashboardTab}
            onClick={() => setActiveTab(tab.id)}
            title={tab.locked ? "Disponible en plan Premium" : undefined}
          >
            {tab.locked && <span aria-label="Premium">🔒 </span>}
            {tab.label}
          </button>
        ))}
      </nav>
      {activeTab === "tournaments" ? (
        activeLocked ? <PremiumUpsell view="tournaments" upgradeUrl={upgradeUrl} /> : <TournamentsPanel slug={slug} initialTournamentId={initialTournamentId} />
      ) : activeTab === "analytics" || activeTab === "finances" ? (
        activeLocked ? (
          <PremiumUpsell view={activeTab} upgradeUrl={upgradeUrl} />
        ) : (
          <PremiumAnalyticsContent slug={slug} view={activeTab} upgradeUrl={upgradeUrl} />
        )
      ) : (
        <BusinessDashboardClient
          slug={slug}
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
          hideTabs
        />
      )}
    </>
  );
}
