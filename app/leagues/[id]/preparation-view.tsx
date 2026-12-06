import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { iconButtonVariants } from '@/app/ui/icon-button'
import { t } from '@/lib/i18n'
import type { MemberRow, SeasonScoreRow, Standing } from '@/lib/leagues/standings'
import type { PalmaresEntrySummary } from '@/lib/leagues/palmares-entry'
import { LeaderboardRealtime } from './leaderboard-realtime'
import { PalmaresEntryCard } from './palmares-entry-card'
import { NextSeasonRoster, type NextSeasonHolder } from './next-season-roster'

/** Chevron du bouton retour (px). */
const BACK_ICON_SIZE = 20

/**
 * Intersaison (#272) : un nouveau venu inscrit seulement pour la saison suivante.
 * Il voit la ligue « en préparation » : la reprise, le classement final de la
 * saison terminée en lecture seule (il n'y figure pas), le palmarès et les inscrits.
 */
export function PreparationView({
  leagueId,
  leagueName,
  finishedSeason,
  nextSeason,
  finalStandings,
  members,
  seasonScores,
  palmares,
  nextHolders,
  currentUserId,
}: {
  leagueId:       string
  leagueName:     string
  finishedSeason: number
  nextSeason:     number
  finalStandings: Standing[]
  members:        MemberRow[]
  seasonScores:   SeasonScoreRow[]
  palmares:       PalmaresEntrySummary
  nextHolders:    NextSeasonHolder[]
  currentUserId:  string
}) {
  return (
    <main className="flex flex-1 flex-col px-page pt-2 pb-6">
      <div className="flex items-center gap-3 py-2">
        <Link href="/leagues" className={iconButtonVariants()} aria-label={t('common.back')}>
          <ChevronLeft size={BACK_ICON_SIZE} aria-hidden />
        </Link>
        <div className="flex flex-1 flex-col gap-0">
          <h1 className="font-display text-xl font-bold leading-tight text-foreground">{leagueName}</h1>
          <p className="text-xs text-text-secondary">{t('leagueDetail.preparingSubtitle', { season: nextSeason })}</p>
        </div>
      </div>

      <div className="mb-4 flex items-center gap-2 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-foreground">
        <span aria-hidden>👋</span>
        <span>{t('leagueDetail.preparingBanner', { season: nextSeason })}</span>
      </div>

      <div className="flex flex-col gap-6">
        <PalmaresEntryCard leagueId={leagueId} summary={palmares} />

        <div className="flex flex-col gap-2">
          <p className="text-xs text-text-secondary">
            {t('leagueDetail.finalStandingsNote', { next: nextSeason })}
          </p>
          <LeaderboardRealtime
            initialStandings={finalStandings}
            members={members}
            seasonScores={seasonScores}
            leagueId={leagueId}
            season={finishedSeason}
            currentUserId={currentUserId}
            title={t('leagueDetail.finalStandingsTitle', { season: finishedSeason })}
            showLive={false}
          />
        </div>

        <NextSeasonRoster nextSeason={nextSeason} holders={nextHolders} />
      </div>
    </main>
  )
}
