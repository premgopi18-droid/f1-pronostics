import { ChevronDown, Trophy } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatNameList, t } from '@/lib/i18n'
import type { HonourEntry, SeasonOutcome } from '@/lib/leagues/palmares'
import { sportingPositions } from '@/lib/leagues/standings'
import { MemberAvatar, PALMARES_ICON_SIZE } from './palmares-ui'

/** Avatar des lignes de saison, du classement déplié et du tableau d'honneur (px). */
const SEASON_ROW_AVATAR = 34
const STANDING_ROW_AVATAR = 22
const HONOUR_ROW_AVATAR = 30
/** Coupe du tableau d'honneur (px). */
const HONOUR_CUP_SIZE = 18

/** Une ligne par saison terminée, dépliable sur son classement final (sans JS). */
export function SeasonList({
  seasons,
  currentUserId,
}: {
  seasons:       readonly SeasonOutcome[]
  currentUserId: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {seasons.map((outcome, index) => {
        const isShared = outcome.champions.length > 1
        const championIds = new Set(outcome.champions.map((champion) => champion.user_id))
        // Place sportive (#275) : une égalité parfaite partage la même place.
        const positions = sportingPositions(outcome.standings)
        const leader = outcome.champions[0] ?? outcome.standings[0]
        let detail = t('palmares.seasonSolo')
        if (isShared) detail = t('palmares.seasonShared', { count: outcome.champions.length })
        else if (outcome.runnerUp && outcome.margin !== null) {
          detail = t('palmares.seasonRunnerUp', { pseudo: outcome.runnerUp.profile.pseudo, margin: outcome.margin })
        }

        return (
          // Une seule saison : dépliée d'office, il n'y a rien d'autre à comparer.
          <details key={outcome.season} open={seasons.length === 1 && index === 0} className="group rounded-2xl border border-border bg-card">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <span className="w-12 shrink-0 font-numeric text-2xl font-bold tabular-nums text-foreground">{outcome.season}</span>
              {leader && <MemberAvatar profile={leader.profile} size={SEASON_ROW_AVATAR} />}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold text-foreground">
                  {formatNameList(outcome.champions.map((champion) => champion.profile.pseudo))}
                  {leader && <> · <span className="font-numeric tabular-nums">{leader.total}</span> {t('palmares.pointsUnit')}</>}
                </span>
                <span className="truncate text-xs text-text-secondary">{detail}</span>
              </span>
              <ChevronDown size={PALMARES_ICON_SIZE.chevron} className="shrink-0 text-text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
            </summary>

            <ol className="flex flex-col gap-1 px-3 pb-3" aria-label={t('palmares.seasonStandingsLabel', { season: outcome.season })}>
              {outcome.standings.map((standing, index) => (
                <li
                  key={standing.user_id}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm',
                    standing.user_id === currentUserId && 'bg-accent-soft',
                  )}
                >
                  <span className="w-5 shrink-0 text-right font-numeric tabular-nums text-text-muted">{positions[index]}</span>
                  <MemberAvatar profile={standing.profile} size={STANDING_ROW_AVATAR} />
                  <span className="min-w-0 flex-1 truncate text-foreground">
                    {standing.user_id === currentUserId ? t('compare.toi') : standing.profile.pseudo}
                  </span>
                  {championIds.has(standing.user_id) && <Trophy size={PALMARES_ICON_SIZE.cup} className="shrink-0 text-gold" aria-hidden />}
                  <span className="font-numeric font-bold tabular-nums text-foreground">{standing.total}</span>
                </li>
              ))}
            </ol>
          </details>
        )
      })}
    </div>
  )
}

/** Titres (coupes) et podiums par membre, sur toutes les saisons terminées. */
export function HonourRoll({ honours }: { honours: readonly HonourEntry[] }) {
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
      {honours.map((entry) => (
        <li key={entry.userId} className="flex items-center gap-3 px-3 py-2.5">
          <MemberAvatar profile={entry.profile} size={HONOUR_ROW_AVATAR} />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{entry.profile.pseudo}</span>
          <span className="flex shrink-0 gap-0.5" role="img" aria-label={titlesLabel(entry.titles)}>
            {entry.titles > 0
              ? Array.from({ length: entry.titles }, (_, index) => (
                  <Trophy key={index} size={HONOUR_CUP_SIZE} className="text-gold" aria-hidden />
                ))
              : <Trophy size={HONOUR_CUP_SIZE} className="text-border" aria-hidden />}
          </span>
          <span className="w-20 shrink-0 text-right text-xs text-text-secondary">
            {entry.podiums === 1
              ? t('palmares.honoursPodiumsOne')
              : t('palmares.honoursPodiumsMany', { count: entry.podiums })}
          </span>
        </li>
      ))}
    </ul>
  )
}

function titlesLabel(titles: number): string {
  if (titles === 0) return t('palmares.honoursTitlesNone')
  if (titles === 1) return t('palmares.honoursTitlesOne')
  return t('palmares.honoursTitlesMany', { count: titles })
}
