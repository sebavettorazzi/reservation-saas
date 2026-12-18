/**
 * Logo de Femori Studio: la palabra "femori" en Manrope 800 con la "i" dibujada
 * como un fémur (los dos cóndilos arriba y el punto como cabeza). Se escala con
 * el font-size del contenedor. Colores: el texto usa currentColor y el punto
 * la variable --femori-logo-dot.
 */
export function FemoriWordmark({ className }: { className?: string }) {
  return (
    <strong className={className} aria-label="femori">
      <span aria-hidden="true">femor</span>
      <svg width="0.401em" height="0.737em" viewBox="-9 -18 30.5 56" aria-hidden="true" style={{ marginLeft: "0.02em" }}>
        <circle cx="3.85" cy="7" r="7" fill="currentColor" />
        <circle cx="8.65" cy="7" r="7" fill="currentColor" />
        <rect x="0" y="7" width="12.5" height="31" rx="1.5" fill="currentColor" />
        <circle cx="6.25" cy="-10" r="6.25" fill="var(--femori-logo-dot, #a9c6a0)" />
      </svg>
    </strong>
  );
}
