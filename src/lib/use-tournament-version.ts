"use client";

import { useEffect, useRef } from "react";

/**
 * Consulta la huella del torneo cada `intervalMs` (y al volver a la pestaña)
 * y llama a `onChange` solo cuando cambia: marcadores, horarios y zonas se
 * actualizan solos en todos los dispositivos que estén mirando.
 */
export function useTournamentVersion(slug: string, tournamentId: string, intervalMs: number, onChange: () => void) {
  const last = useRef<string | null>(null);
  const callback = useRef(onChange);

  useEffect(() => {
    callback.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let stopped = false;
    const url = `/api/businesses/slug/${slug}/tournaments/${tournamentId}/version`;

    async function check() {
      if (document.visibilityState === "hidden") return;
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok || stopped) return;
        const { version } = (await response.json()) as { version: string };
        if (last.current !== null && last.current !== version) callback.current();
        last.current = version;
      } catch {
        // Sin conexión: se reintenta en el próximo turno.
      }
    }

    void check();
    const timer = setInterval(check, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [slug, tournamentId, intervalMs]);
}
