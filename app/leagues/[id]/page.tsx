import { notFound } from 'next/navigation'
import Link from 'next/link'
import { iconButtonVariants } from '@/app/ui/icon-button'
import { ChevronLeft, Settings } from 'lucide-react'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase'
import { getCurrentSeason } from '@/lib/api/cron'
import { t } from '@/lib/i18n'
import { formatParisWeekdayTime } from '@/lib/dates'
import { getCountryCode } from '@/lib/f1/country-codes'
import { findUpcomingGp, findCurrentOrLastGp, findCurrentItemsGp, getLastFinalizedGps } from '@/lib/leagues/league-detail'
import { LeaderboardRealtime } from './leaderboard-realtime'
import { ReadinessSection } from './readiness-section'
import { PalmaresEntryCard } from './palmares-entry-card'
import { summarizePalmaresEntry } from '@/lib/leagues/palmares-entry'
import { buildNextSeasonHolders, leagueSeasonForViewer } from '@/lib/leagues/intersaison'
import { getSeasonPhaseForDisplay } from '@/lib/season/season-phase'
import { PreparationView } from './preparation-view'
import { NextSeasonRoster } from './next-season-roster'
import type { RevealTrigger } from '@/lib/leagues/champion-reveal'
import { buildStandings } from '@/lib/leagues/standings'
import { ItemBubble } from '@/app/components/item-bubble'
import { GP_ITEM_TYPES, type GpItemType } from '@/lib/leagues/league-list'
import type { MemberRow, ScoreRow, SeasonScoreRow, Standing } from '@/lib/leagues/standings'

export default async function LeaguePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const season = getCurrentSeason()
  const supabase = await createClient()
  const userId = (await headers()).get('x-user-id')!
  const now = new Date()

  const [
    { data: league },
    { data: rawMembers },
    { data: scoreRows },
    { data: seasonRows },
    { data: grandsPrix },
    { data: nextQualifying },
    { data: myItems },
    { data: myScoreRows },
    { data: championRows },
    { data: myPalmaresReveal },
    { data: rawNextMembers },
    seasonPhase,
  ] = await Promise.all([
    supabase
      .from('leagues')
      .select('id, name, invite_code, invite_open')
      .eq('id', id)
      .single(),
    supabase
      .from('league_members')
      .select('user_id, is_admin, profiles!user_id ( pseudo, avatar_key, avatar_url )')
      .eq('league_id', id)
      .eq('season', season),
    supabase
      .from('scores')
      .select('user_id, final_score, exact_positions')
      .eq('league_id', id)
      .eq('season', season),
    supabase
      .from('season_scores')
      .select('user_id, total')
      .eq('league_id', id)
      .eq('season', season),
    supabase
      .from('grands_prix')
      .select('id, name, country, circuit, round, is_sprint_weekend, scoring_finalized_at, weekend_starts_at')
      .eq('season', season)
      .eq('is_cancelled', false)
      .order('round', { ascending: false }),
    // Prochaine session de qualifications — pour la bannière deadline
    supabase
      .from('sessions')
      .select('starts_at, gp_id')
      .eq('type', 'qualifying')
      .gt('starts_at', now.toISOString())
      .order('starts_at', { ascending: true })
      .limit(1),
    // Items de l'utilisateur dans cette ligue
    supabase
      .from('user_items')
      .select('item_type, uses_remaining')
      .eq('user_id', userId)
      .eq('league_id', id)
      .eq('season', season),
    // Scores de l'utilisateur avec join sessions → pour l'aperçu par GP
    supabase
      .from('scores')
      .select('final_score, sessions!session_id(gp_id)')
      .eq('user_id', userId)
      .eq('league_id', id)
      .eq('season', season),
    // Champions de chaque saison terminée — carte « Palmarès » (#269)
    supabase
      .from('league_season_champions')
      .select('season, user_id, profiles!user_id ( pseudo )')
      .eq('league_id', id),
    // Animation du champion déjà vue en entrant par l'app → la carte perd son « Nouveau » (#270)
    supabase
      .from('champion_reveal_views')
      .select('trigger')
      .eq('league_id', id)
      .eq('user_id', userId)
      .eq('season', season)
      .eq('trigger', 'palmares' satisfies RevealTrigger)
      .maybeSingle(),
    // Inscrits pour la saison suivante — intersaison (#272)
    supabase
      .from('league_members')
      .select('user_id, is_admin, profiles!user_id ( pseudo, avatar_key, avatar_url )')
      .eq('league_id', id)
      .eq('season', season + 1),
    getSeasonPhaseForDisplay(supabase, season),
  ])

  if (!league) notFound()

  // --- Classement ---
  const toMemberRow = (m: NonNullable<typeof rawMembers>[number]): MemberRow => ({
    user_id: m.user_id,
    is_admin: m.is_admin,
    profile: {
      pseudo: m.profiles?.pseudo ?? '?',
      avatarKey: m.profiles?.avatar_key ?? null,
      avatarUrl: m.profiles?.avatar_url ?? null,
    },
  })
  const members: MemberRow[] = (rawMembers ?? []).map(toMemberRow)
  const nextMembers: MemberRow[] = (rawNextMembers ?? []).map(toMemberRow)
  const normalizedSeasonScores: SeasonScoreRow[] = (seasonRows ?? []).map((r) => ({
    user_id: r.user_id,
    // `total` est nullable en DB (colonne calculée en fin de saison) — 0 tant qu'absent.
    total: r.total ?? 0,
  }))
  const initialStandings: Standing[] = buildStandings(
    members,
    (scoreRows ?? []) as ScoreRow[],
    normalizedSeasonScores,
  )
  const isAdmin = members.some((m) => m.user_id === userId && m.is_admin)
  const memberCount = members.length

  // --- Items ---
  const itemsByType = new Map<GpItemType, number>()
  for (const item of myItems ?? []) {
    itemsByType.set(item.item_type as GpItemType, item.uses_remaining)
  }

  // --- Aperçu saison ---
  const gpList = grandsPrix ?? []
  const myGpScores = new Map<string, number>()
  for (const row of myScoreRows ?? []) {
    // scores → sessions est une relation to-one : PostgREST renvoie un objet, pas un tableau.
    const session = row.sessions
    const gpId = session?.gp_id
    if (!gpId) continue
    myGpScores.set(gpId, (myGpScores.get(gpId) ?? 0) + (row.final_score))
  }
  const lastFinalized = getLastFinalizedGps(gpList as Parameters<typeof getLastFinalizedGps>[0], 3)

  // GP ciblé par le lien « pronos verrouillés » — le plus récent dont le weekend a commencé.
  const compareGp = findCurrentOrLastGp(gpList as Parameters<typeof findCurrentOrLastGp>[0], now)

  // GP cible du bouton « Jouer un item » — premier GP non finalisé (définition items,
  // ≠ upcomingGp) : reste le GP en cours pendant tout son week-end, jusqu'à finalisation.
  const itemsGp = findCurrentItemsGp(gpList as Parameters<typeof findCurrentItemsGp>[0])

  // GP du bloc « Qui est prêt ? » — même définition (GP en cours ou à venir).
  // Relu depuis gpList : le helper renvoie un GrandPrixSummary sans circuit/sprint.
  const readinessGp = itemsGp ? (gpList.find((gp) => gp.id === itemsGp.id) ?? null) : null

  // --- Deadline ---
  const upcomingGp = findUpcomingGp(gpList as Parameters<typeof findUpcomingGp>[0], now)
  const qualifying = (nextQualifying ?? [])[0]
  const deadlineString = qualifying?.starts_at ? formatParisWeekdayTime(qualifying.starts_at) : null

  // --- Palmarès (#269, #270) ---
  const viewerIsCurrentMember = members.some((m) => m.user_id === userId)
  const palmaresSummary = summarizePalmaresEntry(
    (championRows ?? []).map((row) => ({
      season:  row.season,
      user_id: row.user_id,
      pseudo:  row.profiles?.pseudo ?? '?',
    })),
    season,
    // À découvrir : saison jouée (points de fin de saison écrits à la clôture)
    // et animation pas encore vue en entrant par l'app.
    normalizedSeasonScores.some((row) => row.user_id === userId) && myPalmaresReveal === null,
  )

  // --- Intersaison (#272) ---
  const nextHolders = seasonPhase.currentClosed ? buildNextSeasonHolders(members, nextMembers) : []
  const seasonView = leagueSeasonForViewer(
    new Set([
      ...(viewerIsCurrentMember ? [season] : []),
      ...(nextMembers.some((m) => m.user_id === userId) ? [season + 1] : []),
    ]),
    seasonPhase,
  )
  if (seasonView?.kind === 'preparing') {
    return (
      <PreparationView
        leagueId={id}
        leagueName={league.name}
        finishedSeason={seasonView.previousSeason}
        nextSeason={seasonView.season}
        finalStandings={initialStandings}
        members={members}
        seasonScores={normalizedSeasonScores}
        palmares={palmaresSummary}
        nextHolders={nextHolders}
        currentUserId={userId}
      />
    )
  }

  return (
    <main className="flex flex-1 flex-col px-page pt-2 pb-6">
      {/* Header */}
      <div className="flex items-center gap-3 py-2">
        <Link
          href="/leagues"
          className={iconButtonVariants()}
          aria-label={t('common.back')}
        >
          <ChevronLeft size={20} aria-hidden />
        </Link>
        <div className="flex flex-1 flex-col gap-0">
          <h1 className="font-display text-xl font-bold leading-tight text-foreground">
            {league.name}
          </h1>
          <p className="text-xs text-text-secondary">
            {memberCount} {t('leagues.members')} · {t('leagueDetail.season')} {season}
          </p>
        </div>
        {isAdmin && (
          <Link
            href={`/leagues/${id}/admin`}
            className={iconButtonVariants({ tone: "muted" })}
            aria-label={t('admin.pageTitle')}
          >
            <Settings size={18} aria-hidden />
          </Link>
        )}
      </div>

      {/* Intersaison (#272) : la saison est terminée, reprise le 1er janvier */}
      {seasonPhase.currentClosed && (
        <div className="mb-4 flex items-center gap-2 rounded-xl bg-gold-soft px-4 py-2.5 text-sm text-foreground">
          <span aria-hidden>🏁</span>
          <span>{t('leagueDetail.seasonOverBanner', { season })}</span>
        </div>
      )}

      {/* Bannière deadline */}
      {!seasonPhase.currentClosed && deadlineString && (
        <div className="mb-4 flex items-center gap-2 rounded-xl bg-primary/15 px-4 py-2.5 text-sm">
          <span aria-hidden>🏁</span>
          <span className="text-foreground">
            <span className="font-semibold">{t('leagueDetail.deadlineLabel')}</span>
            {' · '}
            {deadlineString}
          </span>
        </div>
      )}

      <div className="flex flex-col gap-6">
        {/* Classement en temps réel */}
        <LeaderboardRealtime
          initialStandings={initialStandings}
          members={members}
          seasonScores={normalizedSeasonScores}
          leagueId={id}
          season={season}
          currentUserId={userId}
          title={seasonPhase.currentClosed ? t('leagueDetail.finalStandingsTitle', { season }) : undefined}
          showLive={!seasonPhase.currentClosed}
        />

        <PalmaresEntryCard leagueId={id} summary={palmaresSummary} />

        {seasonPhase.currentClosed && <NextSeasonRoster nextSeason={season + 1} holders={nextHolders} />}

        {/* Qui est prêt ? — pastilles de soumission pour le GP en cours / à venir */}
        {readinessGp && (
          <ReadinessSection
            gp={{
              id: readinessGp.id,
              name: readinessGp.name,
              country: readinessGp.country,
              circuit: readinessGp.circuit,
              isSprintWeekend: readinessGp.is_sprint_weekend,
              weekendStartsAt: readinessGp.weekend_starts_at,
            }}
            members={initialStandings.map((standing) => ({
              userId: standing.user_id,
              pseudo: standing.profile.pseudo,
              avatarKey: standing.profile.avatarKey,
              avatarUrl: standing.profile.avatarUrl,
            }))}
            currentUserId={userId}
            nowMs={now.getTime()}
          />
        )}

        {/* Mes items disponibles */}
        <section aria-labelledby="items-heading">
          <h2
            id="items-heading"
            className="mb-3 text-2xs font-semibold uppercase tracking-widest text-primary-text"
          >
            {t('leagueDetail.myItemsTitle')}
          </h2>
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="overflow-x-auto pb-0.5 scrollbar-none">
              <div
                className="mx-auto flex w-max gap-3"
                role="list"
                aria-label={t('leagues.itemsAvailable')}
              >
                {GP_ITEM_TYPES.map((itemType) => (
                  <div key={itemType} role="listitem">
                    <ItemBubble
                      itemType={itemType}
                      usesRemaining={itemsByType.get(itemType) ?? 0}
                    />
                  </div>
                ))}
              </div>
            </div>
            {itemsGp && (
              <Link
                href={`/leagues/${id}/gp/${itemsGp.id}/items`}
                className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground pressable hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <span aria-hidden>🎮</span>
                {t('leagueDetail.playItem')}
              </Link>
            )}
          </div>
        </section>

        {/* Aperçu saison */}
        {lastFinalized.length > 0 && (
          <section aria-labelledby="preview-heading">
            <h2
              id="preview-heading"
              className="mb-3 text-2xs font-semibold uppercase tracking-widest text-primary-text"
            >
              {t('leagueDetail.seasonPreviewTitle')}
            </h2>
            <div className="flex flex-col gap-2">
              {lastFinalized.map((gp) => (
                <Link
                  key={gp.id}
                  href={`/leagues/${id}/gp/${gp.id}`}
                  className="flex items-center gap-4 rounded-xl bg-card px-4 py-3 pressable hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <div className="flex flex-col items-center w-8 shrink-0">
                    <span className="font-numeric text-sm font-bold text-text-secondary">
                      {getCountryCode(gp.country)}
                    </span>
                    <span className="text-2xs text-text-muted truncate w-full text-center">
                      {gp.country}
                    </span>
                  </div>
                  <span className="font-numeric text-lg font-bold text-gold tabular-nums">
                    {myGpScores.get(gp.id) ?? 0}{' '}
                    <span className="text-sm font-semibold text-text-secondary">
                      {t('leagueDetail.pts')}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
            <Link
              href="#gps"
              className="mt-3 block text-center text-sm text-text-secondary transition-colors hover:text-foreground"
            >
              {t('leagueDetail.allGps')}
            </Link>
          </section>
        )}

        {/* Pronos verrouillés — compare du GP en cours / dernier GP commencé */}
        {compareGp && (
          <Link
            href={`/leagues/${id}/gp/${compareGp.id}/compare`}
            className="flex items-center justify-center rounded-xl border border-border bg-card px-4 py-3 text-sm text-text-secondary transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t('leagueDetail.lockedPredictions')}
          </Link>
        )}

        {/* Liste complète des GPs */}
        {gpList.length > 0 && (
          <section id="gps" aria-labelledby="gps-heading">
            <h2
              id="gps-heading"
              className="mb-3 text-2xs font-semibold uppercase tracking-widest text-primary-text"
            >
              {t('leagueDetail.weekendsTitle')}
            </h2>
            <div className="flex flex-col gap-1.5">
              {gpList.map((gp) => {
                // `weekend_starts_at` nullable en DB : sans date, le GP n'est pas « passé ».
                const isPast = gp.weekend_starts_at != null && new Date(gp.weekend_starts_at) < now
                const isNext = gp.id === upcomingGp?.id
                return (
                  <Link
                    key={gp.id}
                    href={isPast ? `/leagues/${id}/gp/${gp.id}` : `/predictions/${gp.id}`}
                    className="flex items-center gap-3 rounded-xl bg-card px-4 py-3 pressable hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <span className="w-6 shrink-0 text-right font-numeric text-xs tabular-nums text-text-muted">
                      R{gp.round}
                    </span>
                    <span className="flex-1 text-sm font-medium text-foreground">
                      {gp.name}
                    </span>
                    {gp.scoring_finalized_at != null ? (
                      <span className="text-2xs font-semibold text-success">{t('leagueDetail.gpStatusFinal')}</span>
                    ) : isPast ? (
                      <span className="text-2xs font-semibold text-warning">{t('leagueDetail.gpStatusProvisional')}</span>
                    ) : isNext ? (
                      <span className="text-2xs font-semibold text-primary-text">{t('leagueDetail.gpStatusNext')}</span>
                    ) : (
                      <span className="text-2xs font-semibold text-text-muted">{t('leagueDetail.gpStatusUpcoming')}</span>
                    )}
                    <span className="text-xs text-text-muted">→</span>
                  </Link>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </main>
  )
}
