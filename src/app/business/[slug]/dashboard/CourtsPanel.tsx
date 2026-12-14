"use client";

import { useCallback, useEffect, useState } from "react";
import pageStyles from "./page.module.css";
import styles from "./CourtsPanel.module.css";

type Tariff = { id: string; name: string; duration: number; price: number };

type Court = {
  id: string;
  name: string;
  active: boolean;
  tariffs: Tariff[];
  upcomingAppointments: number;
};

const NEW_TARIFF = "new";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(amount);
}

function tariffLabel(tariff: Tariff) {
  return `${tariff.name} · ${formatCurrency(tariff.price)}`;
}

/**
 * Alta, desactivación y reactivación de canchas. Una cancha nunca se borra:
 * desactivada deja de ofrecerse, pero sus turnos pasados quedan en
 * Estadísticas y Finanzas.
 */
export default function CourtsPanel({
  slug,
  onChange,
  refreshKey,
}: {
  slug: string;
  onChange: () => void;
  /** Cambia cuando se edita un precio en la tarjeta de Precios, para refrescar las tarifas. */
  refreshKey: string;
}) {
  const [courts, setCourts] = useState<Court[]>([]);
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busyCourtId, setBusyCourtId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [tariffId, setTariffId] = useState("");
  const [tariffName, setTariffName] = useState("");
  const [duration, setDuration] = useState("60");
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);

  const apiBase = `/api/businesses/slug/${encodeURIComponent(slug)}/courts`;

  const load = useCallback(async () => {
    const response = await fetch(apiBase);
    if (!response.ok) throw new Error("No se pudieron cargar las canchas.");
    const payload: { courts: Court[]; tariffs: Tariff[] } = await response.json();
    setCourts(payload.courts);
    setTariffs(payload.tariffs);
    setTariffId((current) => current || payload.tariffs[0]?.id || NEW_TARIFF);
  }, [apiBase]);

  useEffect(() => {
    load()
      .catch(() => setFeedback({ tone: "error", text: "No se pudieron cargar las canchas." }))
      .finally(() => setLoading(false));
  }, [load, refreshKey]);

  function resetForm() {
    setFormOpen(false);
    setName("");
    setTariffName("");
    setDuration("60");
    setPrice("");
  }

  async function createCourt(event: React.FormEvent) {
    event.preventDefault();
    const isNewTariff = tariffId === NEW_TARIFF;
    const tariff = isNewTariff
      ? { name: tariffName, duration: Number(duration), price: Number(price) }
      : { serviceId: tariffId };

    if (isNewTariff && (!Number.isFinite(Number(price)) || Number(price) <= 0)) {
      setFeedback({ tone: "error", text: "Ingresá un precio válido." });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, tariff }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo crear la cancha.");

      setFeedback({
        tone: "ok",
        text: `Listo, ${payload.name} ya se puede reservar. Revisá su horario en Horarios.`,
      });
      resetForm();
      await load();
      onChange();
    } catch (error) {
      setFeedback({ tone: "error", text: error instanceof Error ? error.message : "No se pudo crear la cancha." });
    } finally {
      setSaving(false);
    }
  }

  async function setActive(court: Court, active: boolean) {
    if (!active && !window.confirm(`¿Desactivar ${court.name}? Deja de aparecer en la reserva pública. Sus turnos pasados se conservan.`)) {
      return;
    }

    setBusyCourtId(court.id);
    setFeedback(null);
    try {
      const response = await fetch(`${apiBase}/${court.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo actualizar la cancha.");

      setFeedback({ tone: "ok", text: active ? `${court.name} vuelve a estar disponible.` : `${court.name} quedó desactivada.` });
      await load();
      onChange();
    } catch (error) {
      setFeedback({ tone: "error", text: error instanceof Error ? error.message : "No se pudo actualizar la cancha." });
    } finally {
      setBusyCourtId(null);
    }
  }

  return (
    <div className={pageStyles.sideCard}>
      <div className={pageStyles.panelHeader}>
        <div>
          <p className={pageStyles.panelEyebrow}>Canchas</p>
          <h2>Tus canchas</h2>
        </div>
        {!formOpen && (
          <button type="button" className={styles.addButton} onClick={() => setFormOpen(true)}>
            Agregar cancha
          </button>
        )}
      </div>

      {feedback && (
        <p className={feedback.tone === "error" ? styles.error : pageStyles.feedback} role="status">
          {feedback.text}
        </p>
      )}

      {formOpen && (
        <form className={styles.form} onSubmit={createCourt}>
          <label className={pageStyles.priceField}>
            <span>Nombre</span>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Cancha 4" required minLength={2} maxLength={60} />
          </label>

          <label className={pageStyles.priceField}>
            <span>Tipo y precio</span>
            <select className={styles.select} value={tariffId} onChange={(event) => setTariffId(event.target.value)}>
              {tariffs.map((tariff) => (
                <option key={tariff.id} value={tariff.id}>
                  {tariffLabel(tariff)}
                </option>
              ))}
              <option value={NEW_TARIFF}>Otro tipo (nuevo precio)</option>
            </select>
          </label>

          {tariffId === NEW_TARIFF && (
            <div className={styles.newTariff}>
              <label className={pageStyles.priceField}>
                <span>Tipo</span>
                <input value={tariffName} onChange={(event) => setTariffName(event.target.value)} placeholder="Pádel - 90 min" required minLength={2} maxLength={60} />
              </label>
              <label className={pageStyles.priceField}>
                <span>Duración del turno (min)</span>
                <input type="number" min="15" max="480" step="15" value={duration} onChange={(event) => setDuration(event.target.value)} required />
              </label>
              <label className={pageStyles.priceField}>
                <span>Precio</span>
                <input type="number" min="1" step="1" value={price} onChange={(event) => setPrice(event.target.value)} required />
              </label>
            </div>
          )}

          <p className={styles.hint}>Arranca con el mismo horario que tus otras canchas. Lo cambiás en Horarios.</p>

          <div className={styles.formActions}>
            <button type="submit" className={pageStyles.saveButton} disabled={saving}>
              {saving ? "Guardando..." : "Crear cancha"}
            </button>
            <button type="button" className={styles.linkButton} onClick={resetForm} disabled={saving}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className={styles.hint}>Cargando canchas…</p>
      ) : (
        <div className={pageStyles.courtList}>
          {courts.map((court) => (
            <div key={court.id} className={`${pageStyles.courtRow} ${court.active ? "" : styles.inactive}`}>
              <div>
                <strong>
                  {court.name}
                  {!court.active && <em className={styles.badge}>Desactivada</em>}
                </strong>
                <span className={styles.meta}>
                  {court.tariffs.map(tariffLabel).join(" / ") || "Sin tarifa"}
                  {court.active && court.upcomingAppointments > 0 &&
                    ` · ${court.upcomingAppointments} ${court.upcomingAppointments === 1 ? "reserva" : "reservas"} por delante`}
                </span>
              </div>
              <button
                type="button"
                className={court.active ? styles.deactivateButton : styles.linkButton}
                disabled={busyCourtId === court.id}
                onClick={() => setActive(court, !court.active)}
              >
                {busyCourtId === court.id ? "..." : court.active ? "Desactivar" : "Reactivar"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
