import { cn } from '@/lib/utils'
import { t } from '@/lib/i18n'
import { sportingPositions, type Standing } from '@/lib/leagues/standings'
import { PODIUM_SIZE } from '@/lib/leagues/palmares'
import { MemberAvatar } from './palmares-ui'

/**
 * Place des marches dans la grille (1er au centre, 2e à gauche, 3e à droite). Le DOM reste
 * dans l'ordre du classement : un lecteur d'écran annonce 1er, 2e, 3e.
 */
const STEP_PLACEMENT_CLASS = ['col-start-2 row-start-1', 'col-start-1 row-start-1', 'col-start-3 row-start-1'] as const

/** Hauteur des marches (px) par place, et taille des avatars. */
const PODIUM_DIMENSIONS = {
  regular: { stepHeights: [78, 58, 44], avatar: 40, championAvatar: 44 },
  compact: { stepHeights: [54, 40, 30], avatar: 32, championAvatar: 36 },
} as const

/** Couleur de marche par place (1er, 2e, 3e). */
const STEP_COLOR_CLASS = ['bg-gold', 'bg-silver', 'bg-bronze'] as const

/**
 * Podium d'une saison (terminée ou provisoire). Moins de trois membres classés :
 * les marches vides ne sont pas dessinées.
 */
export function SeasonPodium({
  standings,
  championIds,
  compact = false,
  label,
}: {
  standings:   readonly Standing[]
  championIds: ReadonlySet<string>
  compact?:    boolean
  /** Nom accessible du podium (ex. « Podium 2026 »). */
  label:       string
}) {
  const dimensions = compact ? PODIUM_DIMENSIONS.compact : PODIUM_DIMENSIONS.regular
  const podium = standings.slice(0, PODIUM_SIZE)
  const positions = sportingPositions(podium)

  return (
    <ol className="grid grid-cols-3 items-end gap-2" aria-label={label}>
      {podium.map((standing, index) => {
        const isChampion = championIds.has(standing.user_id)
        // Place sportive (#275) : deux 2es ex æquo ont tous deux une marche de 2e.
        const step = positions[index] - 1
        return (
          <li key={standing.user_id} className={cn('flex min-w-0 flex-col items-center gap-1.5 text-center', STEP_PLACEMENT_CLASS[index])}>
            <MemberAvatar
              profile={standing.profile}
              size={isChampion ? dimensions.championAvatar : dimensions.avatar}
              champion={isChampion}
            />
            <span className="max-w-full truncate text-xs font-semibold text-foreground">{standing.profile.pseudo}</span>
            <span className="font-numeric text-sm font-bold tabular-nums text-text-secondary">
              {standing.total} {t('palmares.pointsUnit')}
            </span>
            <span
              className={cn(
                'grid w-full place-items-start justify-center rounded-t-lg pt-1 font-numeric text-xl font-bold text-foreground-inverse',
                STEP_COLOR_CLASS[step],
              )}
              style={{ height: dimensions.stepHeights[step] }}
            >
              {positions[index]}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
