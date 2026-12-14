"use client";

import { useState } from "react";
import styles from "./page.module.css";

type Props = {
  slug: string;
  initialPhone: string | null;
};

/**
 * WhatsApp del dueño para los avisos de reserva nueva, turno confirmado y turno
 * cancelado. Vacío = sin avisos.
 */
export default function OwnerAlertsCard({ slug, initialPhone }: Props) {
  const [savedPhone, setSavedPhone] = useState(initialPhone);
  const [phone, setPhone] = useState(initialPhone ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function save(value: string) {
    try {
      setSaving(true);
      setError(null);
      setFeedback(null);

      const response = await fetch(`/api/businesses/slug/${encodeURIComponent(slug)}/owner-alerts`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: value }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(payload?.error || "No se pudo guardar el número.");
      }

      setSavedPhone(payload.ownerAlertPhone);
      setPhone(payload.ownerAlertPhone ?? "");
      setFeedback(payload.ownerAlertPhone ? "Listo, los avisos van a llegar a este número." : "Avisos apagados.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el número.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`${styles.sideCard} ${styles.ownerAlerts}`}>
      <div className={styles.sectionHeader}>
        <div>
          <p className={styles.sectionEyebrow}>WhatsApp</p>
          <h2>Avisos al dueño</h2>
        </div>
      </div>
      <p className={styles.subtle}>
        Te mandamos un WhatsApp cuando entra una reserva y cuando un cliente confirma o cancela su turno.
      </p>
      {error && <p className={styles.error}>{error}</p>}
      {feedback && <p className={styles.feedback}>{feedback}</p>}
      <label className={styles.field}>
        <span>Tu WhatsApp</span>
        <input
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="Ej. 11 2345-6789"
        />
      </label>
      <div className={styles.heroActions}>
        <button
          type="button"
          className={styles.primaryButton}
          disabled={saving || phone.trim() === (savedPhone ?? "")}
          onClick={() => save(phone)}
        >
          {saving ? "Guardando..." : "Guardar"}
        </button>
        {savedPhone ? (
          <button type="button" className={styles.secondaryLink} disabled={saving} onClick={() => save("")}>
            Apagar avisos
          </button>
        ) : null}
      </div>
    </div>
  );
}
