const SURNAME_PARTICLES = new Set(["de", "del", "la", "las", "los", "da", "di", "do", "dos", "van", "von", "y"]);

/** Apellido para los cuadros: la última palabra, con "de", "del", "la"... si van antes ("De la Fuente"). */
export function surname(fullName: string) {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return words[0] ?? "";
  let start = words.length - 1;
  while (start > 1 && SURNAME_PARTICLES.has(words[start - 1].toLowerCase())) start -= 1;
  return words.slice(start).join(" ");
}

/**
 * Nombre corto para fixture, zonas, cuadro y marcadores: "#3 Pérez / Gómez".
 * El número es el orden de inscripción en la categoría (el mismo de la lista del panel),
 * así no se confunden dos parejas con los mismos apellidos. Fútbol usa el nombre del equipo.
 */
export function fixtureTeamName(
  team: { player1Name: string; player2Name: string; teamName?: string | null },
  number: number
) {
  return team.teamName || `#${number} ${surname(team.player1Name)} / ${surname(team.player2Name)}`;
}
