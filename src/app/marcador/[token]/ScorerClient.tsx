"use client";

import { useCallback, useEffect, useState } from "react";
import ScoreBoard, { type ScoreBoardAction } from "../../business/[slug]/torneos/ScoreBoard";
import type { MatchScoreView } from "../../business/[slug]/torneos/MatchScore";
import FootballBoard, { type FootballAction, type FootballBoardMatch } from "../../business/[slug]/torneos/FootballBoard";
import styles from "./page.module.css";

type ScorerData = {
  business: { name: string; slug: string | null; logoUrl: string | null };
  tournament: { id: string; name: string; goldenPoint: boolean; sport: "PADEL" | "FOOTBALL" };
  category: string;
  match: MatchScoreView & {
    ready: boolean;
    manual: boolean;
    court: string | null;
    stage: "GROUP" | "KNOCKOUT";
    football?: FootballBoardMatch["football"];
  };
};

/**
 * Pantalla del link de marcador: el tablero y los botones. Se refresca cada
 * 3 segundos para que dos personas cargando el mismo partido vean lo mismo.
 */
export default function ScorerClient({ token, initial }: { token: string; initial: ScorerData }) {
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const api = `/api/scorer/${encodeURIComponent(token)}`;

  const refresh = useCallback(async () => {
    const response = await fetch(api, { cache: "no-store" });
    if (response.ok) setData((await response.json()) as ScorerData);
    else if (response.status === 404) setError("Este link ya no sirve. Pedile uno nuevo al organizador.");
  }, [api]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!busy) void refresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [refresh, busy]);

  async function act(action: ScoreBoardAction | FootballAction) {
    setBusy(true);
    setError(null);
    const response = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
    });
    const payload = (await response.json().catch(() => null)) as (ScorerData & { error?: string }) | null;
    setBusy(false);
    if (!response.ok || !payload) {
      setError(payload?.error ?? "No se pudo guardar. Revisá la conexión y probá de nuevo.");
      return;
    }
    setData(payload);
  }

  const { match } = data;
  const publicUrl = data.business.slug ? `/business/${data.business.slug}/torneos/${data.tournament.id}` : null;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>
          {data.tournament.name}
          {match.football ? "" : ` · ${data.category}`}
        </p>
        <h1>
          {match.title}
          {match.court ? <small> · {match.court}</small> : null}
        </h1>
      </header>

      {!match.ready ? (
        <p className={styles.notice}>Todavía no se sabe quiénes juegan este partido.</p>
      ) : match.football ? (
        <>
          {match.manual && <p className={styles.notice}>El organizador cargó el resultado final.</p>}
          <FootballBoard
            match={{ ...match, football: match.football }}
            onAction={match.manual ? undefined : (action) => void act(action)}
            busy={busy}
          />
        </>
      ) : match.manual ? (
        <>
          <ScoreBoard match={match} />
          <p className={styles.notice}>El organizador cargó el resultado final.</p>
        </>
      ) : (
        <>
          {match.status === "PENDING" && match.current && !match.current.server && (
            <p className={styles.notice}>Antes de empezar, marcá quién saca con el botón ● Saca.</p>
          )}
          <ScoreBoard match={match} onAction={act} busy={busy} />
        </>
      )}

      {error && <p className={styles.error}>{error}</p>}

      {publicUrl && (
        <a className={styles.link} href={publicUrl}>
          Ver todo el torneo
        </a>
      )}
    </main>
  );
}
