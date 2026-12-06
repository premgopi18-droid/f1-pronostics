import { notFound } from 'next/navigation'
import Link from 'next/link'
import { headers } from 'next/headers'
import { ChevronLeft } from 'lucide-react'
import { iconButtonVariants } from '@/app/ui/icon-button'
import { getCurrentSeason } from '@/lib/api/cron'
import { t } from '@/lib/i18n'
import { buildPalmares } from '@/lib/leagues/palmares'
import { FROM_PUSH_PARAM } from '@/lib/leagues/champions'
import { buildPersonalStatsPeriods } from '@/lib/leagues/personal-stats-view'
import {
  buildRevealCopy,
  celebratedSeason,
  isRevealEligible,
  revealTriggerFromParam,
  shouldAutoPlayReveal,
} from '@/lib/leagues/champion-reveal'
import { loadPalmaresData } from './palmares-data'
import { loadPersonalStatsData, profileLookup } from './my-stats-data'
import { PersonalStats } from './personal-stats'
import { ChampionReveal } from './champion-reveal'
import { ChampionHero, RaceStrip, RunningHero } from './champion-hero'
import { SeasonPodium } from './season-podium'
import { HonourRoll, SeasonList } from './season-list'
import { RecordsGrid } from './records-grid'
import { PALMARES_ICON_SIZE, PALMARES_TITLE_ID, PalmaresSection } from './palmares-ui'

/** Le tableau d'honneur n'a de sens qu'à partir de deux saisons terminées. */
const MIN_SEASONS_FOR_HONOURS = 2

export default async function PalmaresPage({
  params,
  searchParams,
}: {
  params:       Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id: leagueId } = await params
  const trigger = revealTriggerFromParam((await searchParams)[FROM_PUSH_PARAM])
  const userId = (await headers()).get('x-user-id')!
  const currentSeason = getCurrentSeason()

  const [data, personalData] = await Promise.all([
    loadPalmaresData(leagueId, currentSeason, userId),
    loadPersonalStatsData(leagueId, userId),
  ])
  // Ligue inconnue, ou dont l'utilisateur n'a jamais été membre (la RLS ne renvoie rien).
  if (!data || !data.input.members.some((member) => member.user_id === userId)) notFound()

  const view = buildPalmares(data.input)
  const personalPeriods = personalData && buildPersonalStatsPeriods(personalData.input, {
    ...personalData.lookups,
    profile: profileLookup(data.input.members),
  })
  const [latest] = view.closedSeasons
  const closedCount = view.closedSeasons.length

  let subtitle = t('palmares.subtitleRunning', { league: data.leagueName, season: currentSeason })
  if (closedCount === 1) subtitle = t('palmares.subtitleClosedOne', { league: data.leagueName })
  if (closedCount > 1)  subtitle = t('palmares.subtitleClosedMany', { league: data.leagueName, count: closedCount })

  const latestChampionTitles = latest?.champions.length === 1
    ? view.honours.find((entry) => entry.userId === latest.champions[0].user_id)?.titles ?? null
    : null

  // Animation du champion (#270) : même règle que la Server Action (isRevealEligible).
  const revealSeason = celebratedSeason(latest?.season ?? null, currentSeason)
  const showReveal = latest !== undefined && isRevealEligible({
    season:               revealSeason,
    championsRecorded:    data.currentSeasonChampionsRecorded,
    viewerHasSeasonTotal: data.input.seasonTotals.some(
      (row) => row.user_id === userId && row.season === revealSeason,
    ),
  })

  return (
    <main className="flex flex-1 flex-col px-page pt-2 pb-6">
      <div className="flex items-center gap-3 py-2">
        <Link href={`/leagues/${leagueId}`} className={iconButtonVariants()} aria-label={t('palmares.back')}>
          <ChevronLeft size={PALMARES_ICON_SIZE.back} aria-hidden />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 id={PALMARES_TITLE_ID} tabIndex={-1} className="font-display text-xl font-bold leading-tight text-foreground focus:outline-none">{t('palmares.title')}</h1>
          <p className="truncate text-xs text-text-secondary">{subtitle}</p>
        </div>
      </div>

      <div className="mt-2 flex flex-col gap-6">
        {latest ? (
          <div className="flex flex-col gap-2">
            <ChampionHero outcome={latest} titles={latestChampionTitles} currentUserId={userId} />
            {view.currentSeason && <RaceStrip preview={view.currentSeason} />}
          </div>
        ) : (
          view.currentSeason && <RunningHero preview={view.currentSeason} />
        )}

        {latest && !view.currentSeason && (
          <PalmaresSection id="podium-heading" title={t('palmares.podiumTitle', { season: latest.season })}>
            <div className="rounded-2xl border border-border bg-card px-4 pt-4">
              <SeasonPodium
                standings={latest.standings}
                championIds={new Set(latest.champions.map((champion) => champion.user_id))}
                label={t('palmares.podiumTitle', { season: latest.season })}
              />
            </div>
          </PalmaresSection>
        )}

        {closedCount >= MIN_SEASONS_FOR_HONOURS && (
          <PalmaresSection id="honours-heading" title={t('palmares.honoursTitle')}>
            <HonourRoll honours={view.honours} />
          </PalmaresSection>
        )}

        {closedCount > 0 && (
          <PalmaresSection id="seasons-heading" title={t('palmares.seasonsTitle')}>
            <SeasonList seasons={view.closedSeasons} currentUserId={userId} />
          </PalmaresSection>
        )}

        <PalmaresSection id="records-heading" title={t('palmares.recordsTitle')}>
          <RecordsGrid records={view.records} />
        </PalmaresSection>

        {/* Stats individuelles (#280) : masquées si leur lecture a échoué. */}
        {personalPeriods && <PersonalStats periods={personalPeriods} />}
      </div>

      {/* Rendu dès que la saison est célébrable (même déjà vue) : le composant garde son
          état si la page est rafraîchie pendant l'animation. `autoPlay` décide s'il s'ouvre. */}
      {showReveal && (
        <ChampionReveal
          autoPlay={shouldAutoPlayReveal(showReveal, trigger, data.seenRevealTriggers)}
          leagueId={leagueId}
          season={latest.season}
          trigger={trigger}
          champions={latest.champions}
          copy={buildRevealCopy(latest, userId, { leagueName: data.leagueName, titles: latestChampionTitles })}
          returnFocusId={PALMARES_TITLE_ID}
        />
      )}
    </main>
  )
}
