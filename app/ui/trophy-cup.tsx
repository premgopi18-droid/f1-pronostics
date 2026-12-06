import { cn } from '@/lib/utils'

/** Proportions du dessin (viewBox 96 × 110). */
const VIEWBOX_WIDTH  = 96
const VIEWBOX_HEIGHT = 110

/**
 * Coupe de champion dorée (palmarès #269, révélation #270). Décorative.
 * Couleurs en classes Tailwind (propriétés CSS) et jamais en attributs SVG
 * `fill="var(--x)"`, que WebKit ne résout pas.
 */
export function TrophyCup({ width, className }: { width: number; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
      width={width}
      height={(width * VIEWBOX_HEIGHT) / VIEWBOX_WIDTH}
      aria-hidden
      className={cn('shrink-0', className)}
    >
      {/* Anses */}
      <path d="M22 18c-14 0-15 22 4 26M74 18c14 0 15 22-4 26" className="fill-none stroke-gold" strokeWidth={5} strokeLinecap="round" />
      {/* Coupe */}
      <path d="M20 10h56v20c0 22-12 34-28 34S20 52 20 30z" className="fill-gold" />
      {/* Reflet */}
      <path d="M30 14h6v18c0 10 4 18 10 22-10-2-16-12-16-22z" className="fill-white/50" />
      {/* Ombre latérale */}
      <path d="M62 12h10v18c0 16-7 27-16 31 4-7 6-18 6-31z" className="fill-black/15" />
      {/* Pied */}
      <rect x="43" y="63" width="10" height="14" className="fill-gold" />
      <path d="M34 77h28l4 9H30z" className="fill-gold" />
      {/* Socle et plaque */}
      <rect x="24" y="86" width="48" height="18" rx="3" className="fill-surface-2 stroke-gold" />
      <rect x="34" y="92" width="28" height="6" rx="1.5" className="fill-gold/80" />
    </svg>
  )
}
