/** Isotipo de Femori Studio: una F armada en dos piezas. */
export function FemoriMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size * 0.8} height={size} viewBox="0 0 80 100" aria-hidden="true">
      <path d="M12 88V20Q12 8 24 8H68" stroke="currentColor" strokeWidth="18" strokeLinecap="round" fill="none" />
      <path d="M34 50H58" stroke="var(--femori-accent, #e8693f)" strokeWidth="18" strokeLinecap="round" />
    </svg>
  );
}
