/**
 * Cambia parámetros de la dirección sin navegar (null los saca), para que al
 * recargar el panel vuelva a la misma pestaña y al mismo torneo.
 */
export function setUrlQuery(changes: Record<string, string | null>) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
}
