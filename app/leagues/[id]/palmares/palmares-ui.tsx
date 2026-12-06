import type { ReactNode } from 'react'
import { UserAvatar } from '@/app/components/user-avatar'
import { cn } from '@/lib/utils'
import type { ProfileSummary } from '@/lib/leagues/standings'

// Primitives d'affichage partagées par les sections du palmarès (#269).

/** Titre de section, même style que la page ligue (`CLASSEMENT SAISON`…). */
export function PalmaresSection({
  id,
  title,
  action,
  children,
}: {
  id:       string
  title:    string
  /** Contrôle optionnel aligné à droite du titre (ex. sélecteur de période). */
  action?:  ReactNode
  children: ReactNode
}) {
  const heading = (
    <h2 id={id} className={cn('text-2xs font-semibold uppercase tracking-widest text-primary-text', !action && 'mb-3')}>
      {title}
    </h2>
  )
  return (
    <section aria-labelledby={id}>
      {action ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {heading}
          {action}
        </div>
      ) : heading}
      {children}
    </section>
  )
}

/** Épaisseur de l'anneau doré du champion (px). */
const CHAMPION_RING_PX = 3

/** Titre de la page : reprend le focus à la fermeture de l'animation du champion (#270). */
export const PALMARES_TITLE_ID = 'palmares-title'

/** Icônes du palmarès (px) : chevrons de navigation et de dépliage, petites coupes. */
export const PALMARES_ICON_SIZE = { back: 20, chevron: 18, cup: 14 } as const

/**
 * Avatar d'un membre (photo cerclée de la couleur du casque, ou casque), avec un
 * anneau doré optionnel pour le ou les champions. Décoratif : le pseudo est
 * toujours écrit à côté, un lecteur d'écran ne doit pas l'annoncer deux fois.
 */
export function MemberAvatar({
  profile,
  size,
  champion = false,
  className,
}: {
  profile:   ProfileSummary
  size:      number
  champion?: boolean
  className?: string
}) {
  const avatar = (
    <UserAvatar avatarKey={profile.avatarKey} avatarUrl={profile.avatarUrl} size={size} label={profile.pseudo} />
  )
  if (!champion) return <span aria-hidden className={cn('shrink-0', className)}>{avatar}</span>
  return (
    <span aria-hidden className={cn('shrink-0 rounded-full bg-gold', className)} style={{ padding: CHAMPION_RING_PX }}>
      {avatar}
    </span>
  )
}
