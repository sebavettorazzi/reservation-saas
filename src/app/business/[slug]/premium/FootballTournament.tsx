"use client";

import { useState } from "react";
import styles from "./FootballTournament.module.css";

export type FootballTeamPlayer = {
  id: string;
  name: string;
  dni: string;
  number: number | null;
  yellows: number;
  reds: number;
};

export type ScorerRow = { playerId: string; name: string; team: string; goals: number; assists: number };

const MAX_PLAYERS = 14;

/**
 * Lista de buena fe de un equipo en el panel: jugadores con DNI, número y
 * tarjetas del torneo; se puede sumar (hasta 14) o sacar jugadores.
 */
export function FootballRoster({
  team,
  busy,
  onChange,
}: {
  team: { id: string; players: FootballTeamPlayer[] };
  busy: boolean;
  onChange: (path: string, init: RequestInit, okText?: string) => Promise<boolean>;
}) {
  const [form, setForm] = useState({ name: "", dni: "", number: "" });

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const ok = await onChange(
      `${team.id}/players`,
      { method: "POST", body: JSON.stringify(form) },
      `${form.name} sumado a la lista.`
    );
    if (ok) setForm({ name: "", dni: "", number: "" });
  }

  return (
    <div className={styles.roster}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>#</th>
            <th>Jugador</th>
            <th>DNI</th>
            <th title="Amarillas / rojas en el torneo">Tarjetas</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {team.players.map((player) => (
            <tr key={player.id}>
              <td>{player.number ?? ""}</td>
              <td>{player.name}</td>
              <td>{player.dni}</td>
              <td>
                {player.yellows > 0 && `🟨${player.yellows > 1 ? `×${player.yellows}` : ""}`}
                {player.reds > 0 && ` 🟥${player.reds > 1 ? `×${player.reds}` : ""}`}
              </td>
              <td>
                <button
                  type="button"
                  className={styles.remove}
                  disabled={busy}
                  aria-label={`Sacar a ${player.name}`}
                  onClick={() => {
                    if (window.confirm(`¿Sacar a ${player.name} de la lista?`)) {
                      void onChange(`${team.id}/players/${player.id}`, { method: "DELETE" }, "Jugador sacado de la lista.");
                    }
                  }}
                >
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {team.players.length < MAX_PLAYERS ? (
        <form className={styles.addRow} onSubmit={add}>
          <input
            required
            placeholder="Nombre y apellido"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          />
          <input
            required
            inputMode="numeric"
            placeholder="DNI"
            value={form.dni}
            onChange={(event) => setForm((current) => ({ ...current, dni: event.target.value }))}
          />
          <input
            inputMode="numeric"
            placeholder="N°"
            value={form.number}
            onChange={(event) => setForm((current) => ({ ...current, number: event.target.value }))}
          />
          <button type="submit" disabled={busy}>
            Sumar
          </button>
        </form>
      ) : (
        <p className={styles.hint}>La lista está completa (14 jugadores).</p>
      )}
    </div>
  );
}

/** Tabla de goleadores (y asistencias) del torneo. */
export function ScorersTable({ rows, limit = 15 }: { rows: ScorerRow[]; limit?: number }) {
  const scorers = rows.filter((row) => row.goals > 0).slice(0, limit);
  const assists = [...rows]
    .filter((row) => row.assists > 0)
    .sort((left, right) => right.assists - left.assists || left.name.localeCompare(right.name))
    .slice(0, limit);

  return (
    <div className={styles.scorers}>
      <div>
        <strong>Goleadores</strong>
        {scorers.length === 0 ? (
          <p className={styles.hint}>Todavía no hay goles con autor.</p>
        ) : (
          <ol className={styles.ranking}>
            {scorers.map((row) => (
              <li key={row.playerId}>
                <span>
                  {row.name} <small>{row.team}</small>
                </span>
                <b>{row.goals}</b>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div>
        <strong>Asistencias</strong>
        {assists.length === 0 ? (
          <p className={styles.hint}>Todavía no hay asistencias cargadas.</p>
        ) : (
          <ol className={styles.ranking}>
            {assists.map((row) => (
              <li key={row.playerId}>
                <span>
                  {row.name} <small>{row.team}</small>
                </span>
                <b>{row.assists}</b>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
