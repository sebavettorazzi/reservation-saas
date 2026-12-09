"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "./CourtHoursPanel.module.css";

type WeeklySchedule = {
  weekday: number;
  startMinute: number;
  endMinute: number;
  slotInterval: number;
  isOpen: boolean;
};

type Court = {
  id: string;
  name: string;
  schedules: WeeklySchedule[];
  /** Duración más corta de los servicios de la cancha, para calcular el último turno. */
  minDuration: number | null;
};

type ScheduleException = {
  id: string;
  date: string;
  staffId: string;
  staffName: string;
  isOpen: boolean;
  startMinute: number | null;
  endMinute: number | null;
  note: string | null;
};

type DayDraft = Pick<WeeklySchedule, "weekday" | "startMinute" | "endMinute" | "isOpen">;

const ALL = "ALL";
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const INTERVALS = [30, 45, 60, 90, 120];
const DEFAULT_DAY: Omit<DayDraft, "weekday"> = { startMinute: 18 * 60, endMinute: 24 * 60, isOpen: false };

function formatMinutes(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Horarios cada 30 minutos de 00:00 a 24:00 (medianoche), más el valor actual si no cae en la grilla. */
function timeOptions(current: number) {
  const values = new Set(Array.from({ length: 49 }, (_, index) => index * 30));
  values.add(current);

  return [...values].sort((left, right) => left - right);
}

/** Hora de inicio del último turno que entra entre la apertura y el cierre. */
function lastSlotStart(startMinute: number, endMinute: number, interval: number, duration: number | null) {
  if (!duration || endMinute - startMinute < duration) return null;
  return startMinute + Math.floor((endMinute - duration - startMinute) / interval) * interval;
}

function todayInArgentina() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" });
}

function weekdayOf(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
}

function formatDate(date: string) {
  const label = new Date(`${date}T12:00:00-03:00`).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Argentina/Cordoba",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function draftFromCourt(court: Court | undefined): { days: DayDraft[]; interval: number } {
  return {
    days: WEEK_ORDER.map((weekday) => {
      const schedule = court?.schedules.find((item) => item.weekday === weekday);
      return schedule
        ? { weekday, startMinute: schedule.startMinute, endMinute: schedule.endMinute, isOpen: schedule.isOpen }
        : { weekday, ...DEFAULT_DAY };
    }),
    interval: court?.schedules[0]?.slotInterval ?? 60,
  };
}

function sameWeek(left: Court, right: Court) {
  const key = (court: Court) =>
    WEEK_ORDER.map((weekday) => {
      const schedule = court.schedules.find((item) => item.weekday === weekday);
      return schedule
        ? `${schedule.isOpen}-${schedule.startMinute}-${schedule.endMinute}-${schedule.slotInterval}`
        : "none";
    }).join("|");

  return key(left) === key(right);
}

function TimeSelect({
  value,
  onChange,
  disabled,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <select aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))}>
      {timeOptions(value).map((minutes) => (
        <option key={minutes} value={minutes}>{formatMinutes(minutes)}</option>
      ))}
    </select>
  );
}

/**
 * Sección Horarios del panel: horario semanal por cancha (o para todas) y
 * días especiales por fecha (cerrar o cambiar apertura y cierre). Lo que se
 * guarda acá lo respetan la reserva pública y los turnos libres de la Agenda.
 */
export default function CourtHoursPanel({ slug }: { slug: string }) {
  const [courts, setCourts] = useState<Court[] | null>(null);
  const [exceptions, setExceptions] = useState<ScheduleException[]>([]);
  const [loadError, setLoadError] = useState(false);

  const [weekTarget, setWeekTarget] = useState<string>(ALL);
  const [days, setDays] = useState<DayDraft[]>([]);
  const [interval, setSlotInterval] = useState(60);
  const [savingWeek, setSavingWeek] = useState(false);
  const [weekFeedback, setWeekFeedback] = useState<string | null>(null);

  const [exceptionDate, setExceptionDate] = useState("");
  const [exceptionTarget, setExceptionTarget] = useState<string>(ALL);
  const [exceptionOpen, setExceptionOpen] = useState(false);
  const [exceptionStart, setExceptionStart] = useState(18 * 60);
  const [exceptionEnd, setExceptionEnd] = useState(24 * 60);
  const [exceptionNote, setExceptionNote] = useState("");
  const [savingException, setSavingException] = useState(false);
  const [exceptionFeedback, setExceptionFeedback] = useState<{ text: string; warning?: boolean } | null>(null);

  const api = `/api/businesses/slug/${encodeURIComponent(slug)}`;

  useEffect(() => {
    Promise.all([
      fetch(`${api}/schedules`).then((response) => (response.ok ? response.json() : Promise.reject())),
      fetch(`${api}/schedule-exceptions`).then((response) => (response.ok ? response.json() : Promise.reject())),
    ])
      .then(([loadedCourts, payload]: [Court[], { exceptions: ScheduleException[] }]) => {
        setCourts(loadedCourts);
        setExceptions(payload.exceptions);
        const draft = draftFromCourt(loadedCourts[0]);
        setDays(draft.days);
        setSlotInterval(draft.interval);
      })
      .catch(() => setLoadError(true));
  }, [api]);

  const targetCourts = useMemo(
    () => (courts ?? []).filter((court) => weekTarget === ALL || court.id === weekTarget),
    [courts, weekTarget]
  );
  const courtsDiffer = weekTarget === ALL && targetCourts.some((court) => !sameWeek(court, targetCourts[0]));
  const shortestDuration = targetCourts.reduce<number | null>(
    (shortest, court) =>
      court.minDuration == null ? shortest : shortest == null ? court.minDuration : Math.min(shortest, court.minDuration),
    null
  );

  function selectWeekTarget(target: string) {
    setWeekTarget(target);
    setWeekFeedback(null);
    const draft = draftFromCourt((courts ?? []).find((court) => target === ALL || court.id === target));
    setDays(draft.days);
    setSlotInterval(draft.interval);
  }

  function updateDay(weekday: number, patch: Partial<DayDraft>) {
    setDays((current) => current.map((day) => (day.weekday === weekday ? { ...day, ...patch } : day)));
  }

  async function saveWeek() {
    const invalid = days.find((day) => day.isOpen && day.startMinute >= day.endMinute);
    if (invalid) {
      setWeekFeedback(`${WEEKDAY_NAMES[invalid.weekday]}: el cierre tiene que ser después de la apertura.`);
      return;
    }

    try {
      setSavingWeek(true);
      setWeekFeedback(null);
      const schedules = targetCourts.flatMap((court) =>
        days.map((day) => ({ staffId: court.id, ...day, slotInterval: interval }))
      );
      const response = await fetch(`${api}/schedules`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schedules }),
      });
      if (!response.ok) throw new Error();

      const ids = new Set(targetCourts.map((court) => court.id));
      setCourts((current) =>
        (current ?? []).map((court) =>
          ids.has(court.id)
            ? { ...court, schedules: days.map((day) => ({ ...day, slotInterval: interval })) }
            : court
        )
      );
      setWeekFeedback(
        weekTarget === ALL ? "Horario semanal guardado para todas las canchas." : `Horario semanal de ${targetCourts[0]?.name} guardado.`
      );
    } catch {
      setWeekFeedback("No se pudo guardar el horario semanal.");
    } finally {
      setSavingWeek(false);
    }
  }

  function selectExceptionDate(date: string) {
    setExceptionDate(date);
    if (!date) return;

    // Propone el horario semanal de ese día como punto de partida.
    const court = (courts ?? []).find((item) => exceptionTarget === ALL || item.id === exceptionTarget);
    const schedule = court?.schedules.find((item) => item.weekday === weekdayOf(date));
    if (schedule?.isOpen) {
      setExceptionStart(schedule.startMinute);
      setExceptionEnd(schedule.endMinute);
    }
  }

  async function saveException() {
    if (!exceptionDate) {
      setExceptionFeedback({ text: "Elegí una fecha." });
      return;
    }
    if (exceptionOpen && exceptionStart >= exceptionEnd) {
      setExceptionFeedback({ text: "El cierre tiene que ser después de la apertura." });
      return;
    }

    try {
      setSavingException(true);
      setExceptionFeedback(null);
      const staffIds = (courts ?? [])
        .filter((court) => exceptionTarget === ALL || court.id === exceptionTarget)
        .map((court) => court.id);
      const response = await fetch(`${api}/schedule-exceptions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: exceptionDate,
          staffIds,
          isOpen: exceptionOpen,
          startMinute: exceptionOpen ? exceptionStart : null,
          endMinute: exceptionOpen ? exceptionEnd : null,
          note: exceptionNote.trim() || null,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);

      setExceptions(payload.exceptions);
      setExceptionNote("");
      const outside: number = payload.appointmentsOutside ?? 0;
      setExceptionFeedback(
        outside > 0
          ? {
              warning: true,
              text: `Guardado. Ojo: ${outside === 1 ? "hay 1 reserva" : `hay ${outside} reservas`} de ese día fuera del nuevo horario. No se cancelan solas: revisalas en Agenda.`,
            }
          : { text: `Guardado para el ${formatDate(exceptionDate).toLowerCase()}.` }
      );
    } catch (error) {
      setExceptionFeedback({ text: error instanceof Error && error.message ? error.message : "No se pudo guardar el día especial." });
    } finally {
      setSavingException(false);
    }
  }

  async function removeExceptions(ids: string[]) {
    const response = await fetch(`${api}/schedule-exceptions`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (response.ok) {
      const payload = await response.json();
      setExceptions(payload.exceptions);
      setExceptionFeedback({ text: "Día especial quitado: vuelve el horario semanal." });
    } else {
      setExceptionFeedback({ text: "No se pudo quitar el día especial." });
    }
  }

  // Agrupa las excepciones iguales de una misma fecha para mostrarlas en una sola fila.
  const exceptionGroups = useMemo(() => {
    const groups = new Map<string, { sample: ScheduleException; items: ScheduleException[] }>();
    for (const exception of exceptions) {
      const key = [exception.date, exception.isOpen, exception.startMinute, exception.endMinute, exception.note].join("|");
      const group = groups.get(key) ?? { sample: exception, items: [] };
      group.items.push(exception);
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [exceptions]);

  if (loadError) {
    return <section className={styles.card}><p className={styles.muted}>No se pudieron cargar los horarios.</p></section>;
  }

  if (!courts) {
    return <section className={styles.card}><p className={styles.muted}>Cargando horarios...</p></section>;
  }

  return (
    <div className={styles.wrapper}>
      <section className={styles.card} aria-labelledby="weekly-hours">
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Horario semanal</p>
            <h2 id="weekly-hours">Días y horas de apertura</h2>
          </div>
          <label className={styles.field}>
            <span>Turnos cada</span>
            <select value={interval} onChange={(event) => setSlotInterval(Number(event.target.value))}>
              {[...new Set([...INTERVALS, interval])].sort((a, b) => a - b).map((minutes) => (
                <option key={minutes} value={minutes}>{minutes} min</option>
              ))}
            </select>
          </label>
        </header>

        <div className={styles.chips} role="group" aria-label="Canchas">
          {[{ id: ALL, name: "Todas las canchas" }, ...courts].map((court) => (
            <button
              key={court.id}
              type="button"
              aria-pressed={weekTarget === court.id}
              className={weekTarget === court.id ? styles.chipActive : styles.chip}
              onClick={() => selectWeekTarget(court.id)}
            >
              {court.name}
            </button>
          ))}
        </div>
        {courtsDiffer && (
          <p className={styles.notice}>Las canchas tienen horarios distintos. Se muestra el de {targetCourts[0]?.name}; al guardar se aplica a todas.</p>
        )}

        <div className={styles.week}>
          {days.map((day) => {
            const last = day.isOpen ? lastSlotStart(day.startMinute, day.endMinute, interval, shortestDuration) : null;
            return (
              <div key={day.weekday} className={day.isOpen ? styles.dayRow : `${styles.dayRow} ${styles.dayClosed}`}>
                <label className={styles.dayToggle}>
                  <input type="checkbox" checked={day.isOpen} onChange={(event) => updateDay(day.weekday, { isOpen: event.target.checked })} />
                  <span>{WEEKDAY_NAMES[day.weekday]}</span>
                </label>
                {day.isOpen ? (
                  <>
                    <TimeSelect label={`Apertura del ${WEEKDAY_NAMES[day.weekday]}`} value={day.startMinute} onChange={(value) => updateDay(day.weekday, { startMinute: value })} />
                    <TimeSelect label={`Cierre del ${WEEKDAY_NAMES[day.weekday]}`} value={day.endMinute} onChange={(value) => updateDay(day.weekday, { endMinute: value })} />
                    <span className={styles.hint}>{last != null ? `Último turno ${formatMinutes(last)}` : "Sin turnos"}</span>
                  </>
                ) : (
                  <span className={styles.closedLabel}>Cerrado</span>
                )}
              </div>
            );
          })}
        </div>

        {weekFeedback && <p className={styles.feedback} role="status">{weekFeedback}</p>}
        <button type="button" className={styles.primary} disabled={savingWeek} onClick={saveWeek}>
          {savingWeek ? "Guardando..." : "Guardar horario semanal"}
        </button>
      </section>

      <section className={styles.card} aria-labelledby="special-days">
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Días especiales</p>
            <h2 id="special-days">Cambios por fecha</h2>
          </div>
        </header>
        <p className={styles.muted}>Cerrá un día o cambiá su horario sin tocar el semanal. Ese día manda lo que cargues acá.</p>

        <div className={styles.form}>
          <label className={styles.field}>
            <span>Fecha</span>
            <input type="date" min={todayInArgentina()} value={exceptionDate} onChange={(event) => selectExceptionDate(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Cancha</span>
            <select value={exceptionTarget} onChange={(event) => setExceptionTarget(event.target.value)}>
              <option value={ALL}>Todas las canchas</option>
              {courts.map((court) => <option key={court.id} value={court.id}>{court.name}</option>)}
            </select>
          </label>
          <div className={styles.field}>
            <span>Ese día</span>
            <div className={styles.segmented} role="group" aria-label="Tipo de cambio">
              <button type="button" aria-pressed={!exceptionOpen} className={!exceptionOpen ? styles.segmentActive : styles.segment} onClick={() => setExceptionOpen(false)}>Cerrado</button>
              <button type="button" aria-pressed={exceptionOpen} className={exceptionOpen ? styles.segmentActive : styles.segment} onClick={() => setExceptionOpen(true)}>Otro horario</button>
            </div>
          </div>
          {exceptionOpen && (
            <>
              <label className={styles.field}>
                <span>Abre</span>
                <TimeSelect label="Apertura del día especial" value={exceptionStart} onChange={setExceptionStart} />
              </label>
              <label className={styles.field}>
                <span>Cierra</span>
                <TimeSelect label="Cierre del día especial" value={exceptionEnd} onChange={setExceptionEnd} />
              </label>
            </>
          )}
          <label className={`${styles.field} ${styles.noteField}`}>
            <span>Nota (opcional)</span>
            <input type="text" maxLength={120} placeholder="Ej.: feriado, torneo, mantenimiento" value={exceptionNote} onChange={(event) => setExceptionNote(event.target.value)} />
          </label>
        </div>

        {exceptionFeedback && (
          <p className={exceptionFeedback.warning ? styles.warning : styles.feedback} role="status">{exceptionFeedback.text}</p>
        )}
        <button type="button" className={styles.primary} disabled={savingException} onClick={saveException}>
          {savingException ? "Guardando..." : "Guardar día especial"}
        </button>

        <div className={styles.exceptionList}>
          <p className={styles.eyebrow}>Próximos días especiales</p>
          {exceptionGroups.length === 0 ? (
            <p className={styles.muted}>No hay cambios cargados. Rige el horario semanal.</p>
          ) : (
            exceptionGroups.map(({ sample, items }) => (
              <div key={items.map((item) => item.id).join(",")} className={styles.exceptionRow}>
                <div>
                  <strong>{formatDate(sample.date)}</strong>
                  <span>
                    {sample.isOpen && sample.startMinute != null && sample.endMinute != null
                      ? `De ${formatMinutes(sample.startMinute)} a ${formatMinutes(sample.endMinute)}`
                      : "Cerrado"}
                    {" · "}
                    {items.length === courts.length ? "Todas las canchas" : items.map((item) => item.staffName).join(", ")}
                    {sample.note ? ` · ${sample.note}` : ""}
                  </span>
                </div>
                <button type="button" className={styles.remove} onClick={() => removeExceptions(items.map((item) => item.id))}>Quitar</button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
