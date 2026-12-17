"use client";

import { useEffect, useState } from "react";
import styles from "./FreeSlotsPanel.module.css";

type FreeSlot = {
  start: string;
  end: string;
  serviceId: string;
  serviceName: string;
  price: number;
};

type CourtFreeSlots = {
  staffId: string;
  name: string;
  slots: FreeSlot[];
  hours: { startMinute: number; endMinute: number } | null;
  special: boolean;
  note: string | null;
  tournaments: { name: string; start: string; end: string }[];
};

function formatMinutes(minutes: number) {
  return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Aviso cuando el día no sigue el horario semanal: cerrada u horario especial. */
function dayNotice(court: CourtFreeSlots) {
  const note = court.note ? ` · ${court.note}` : "";

  if (!court.hours) {
    return `Cerrada${note}`;
  }

  if (court.special) {
    return `Horario especial ${formatMinutes(court.hours.startMinute)} a ${formatMinutes(court.hours.endMinute)}${note}`;
  }

  return null;
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Cordoba",
  });
}

/**
 * Turnos libres por cancha para la fecha elegida en la Agenda.
 * Usa el mismo motor de disponibilidad que la reserva pública.
 * `refreshKey` cambia cuando cambian las reservas del día, para recalcular.
 */
export default function FreeSlotsPanel({
  slug,
  date,
  courtFilter = "ALL",
  refreshKey = "",
}: {
  slug: string;
  date: string;
  courtFilter?: string;
  refreshKey?: string;
}) {
  const [courts, setCourts] = useState<CourtFreeSlots[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ date });

    fetch(`/api/businesses/slug/${encodeURIComponent(slug)}/free-slots?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : Promise.reject(response)))
      .then((payload: { courts: CourtFreeSlots[] }) => {
        setCourts(payload.courts);
        setError(false);
      })
      .catch((loadError) => {
        if (!controller.signal.aborted) {
          console.error(loadError);
          setError(true);
        }
      });

    return () => controller.abort();
  }, [slug, date, refreshKey]);

  const visibleCourts = (courts ?? []).filter(
    (court) => courtFilter === "ALL" || court.staffId === courtFilter
  );
  const totalFree = visibleCourts.reduce((total, court) => total + court.slots.length, 0);

  return (
    <section className={styles.panel} aria-label="Turnos libres">
      <div className={styles.header}>
        <span>Turnos libres</span>
        {courts && !error && <strong>{totalFree}</strong>}
      </div>

      {error ? (
        <p className={styles.muted}>No se pudieron cargar los turnos libres.</p>
      ) : !courts ? (
        <p className={styles.muted}>Calculando...</p>
      ) : (
        <div className={styles.courtList}>
          {visibleCourts.map((court) => (
            <div key={court.staffId} className={styles.courtRow}>
              <span className={styles.courtName}>
                {court.name}
                {dayNotice(court) && <small className={court.hours ? styles.special : styles.closed}>{dayNotice(court)}</small>}
              </span>
              {court.tournaments.length > 0 ? (
                <div className={styles.slotList}>
                  {court.tournaments.map((block) => (
                    <span key={`${block.name}-${block.start}`} className={styles.tournament}>
                      🏆 {block.name} · {formatTime(block.start)} a {formatTime(block.end)}
                    </span>
                  ))}
                  {court.slots.map((slot) => (
                    <span key={slot.start} className={styles.slot} title={`${formatTime(slot.start)} a ${formatTime(slot.end)} · ${slot.serviceName}`}>
                      {formatTime(slot.start)}
                    </span>
                  ))}
                </div>
              ) : !court.hours ? (
                <span className={styles.muted}>Sin turnos: la cancha no abre este día</span>
              ) : court.slots.length > 0 ? (
                <div className={styles.slotList}>
                  {court.slots.map((slot) => (
                    <span
                      key={slot.start}
                      className={styles.slot}
                      title={`${formatTime(slot.start)} a ${formatTime(slot.end)} · ${slot.serviceName}`}
                    >
                      {formatTime(slot.start)}
                    </span>
                  ))}
                </div>
              ) : (
                <span className={styles.muted}>Sin turnos libres</span>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
