import { createServiceClient } from '@/lib/supabase'
import { fetchAllPaged } from '@/lib/data/fetch-all-paged'
import type { SeasonGPStatus } from '@/lib/scoring/season-closure'
import type { MemberRow, ScoreRow, SeasonScoreRow } from '@/lib/leagues/standings'

// Persistance de la clôture de saison (#268) : marqueur de saison, claim du push
// champion, et lectures groupées (une requête par table pour toutes les ligues,
// pas une par ligue ni par membre).

export interface LeagueRoster {
  name:    string
  members: MemberRow[]
}

// ── Lecture ───────────────────────────────────────────────────────────────

/** GP non annulés de la saison (une vingtaine de lignes, une requête). */
export async function getSeasonGPs(season: number): Promise<SeasonGPStatus[]> {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('grands_prix')
    .select('round, scoring_finalized_at, weekend_starts_at')
    .eq('season', season)
    .eq('is_cancelled', false)

  if (error) throw error
  return (data ?? []).map((gp) => ({
    round:              gp.round,
    scoringFinalizedAt: gp.scoring_finalized_at,
    weekendStartsAt:    gp.weekend_starts_at,
  }))
}

export async function isSeasonClosed(season: number): Promise<boolean> {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('season_closures')
    .select('season')
    .eq('season', season)
    .maybeSingle()

  if (error) throw error
  return data !== null
}

/** Ligues de la saison, avec leur nom et leurs membres (profil compris). */
export async function getSeasonRosters(season: number): Promise<Map<string, LeagueRoster>> {
  const supabase = createServiceClient()
  const rows = await fetchAllPaged((from, to) =>
    supabase
      .from('league_members')
      .select('id, league_id, user_id, is_admin, leagues!league_id ( name ), profiles!user_id ( pseudo, avatar_key, avatar_url )')
      .eq('season', season)
      .order('id')
      .range(from, to),
  )

  const rosters = new Map<string, LeagueRoster>()
  for (const row of rows) {
    const roster = rosters.get(row.league_id) ?? { name: row.leagues?.name ?? '?', members: [] }
    roster.members.push({
      user_id:  row.user_id,
      is_admin: row.is_admin,
      profile: {
        pseudo:    row.profiles?.pseudo ?? '?',
        avatarKey: row.profiles?.avatar_key ?? null,
        avatarUrl: row.profiles?.avatar_url ?? null,
      },
    })
    rosters.set(row.league_id, roster)
  }
  return rosters
}

/** Scores de GP de la saison, groupés par ligue (entrée de `buildStandings`). */
export async function getSeasonScoreRows(season: number): Promise<Map<string, ScoreRow[]>> {
  const supabase = createServiceClient()
  const rows = await fetchAllPaged((from, to) =>
    supabase
      .from('scores')
      .select('id, league_id, user_id, final_score, exact_positions')
      .eq('season', season)
      .order('id')
      .range(from, to),
  )
  return groupByLeague(rows, (row) => ({
    user_id:         row.user_id,
    final_score:     row.final_score,
    exact_positions: row.exact_positions,
  }))
}

/** Points de fin de saison (WDC/WCC), groupés par ligue. */
export async function getSeasonTotals(season: number): Promise<Map<string, SeasonScoreRow[]>> {
  const supabase = createServiceClient()
  const rows = await fetchAllPaged((from, to) =>
    supabase
      .from('season_scores')
      .select('id, league_id, user_id, total')
      .eq('season', season)
      .order('id')
      .range(from, to),
  )
  return groupByLeague(rows, (row) => ({ user_id: row.user_id, total: row.total ?? 0 }))
}

function groupByLeague<Row extends { league_id: string }, Mapped>(
  rows:  Row[],
  toRow: (row: Row) => Mapped,
): Map<string, Mapped[]> {
  const byLeague = new Map<string, Mapped[]>()
  for (const row of rows) {
    const leagueRows = byLeague.get(row.league_id) ?? []
    leagueRows.push(toRow(row))
    byLeague.set(row.league_id, leagueRows)
  }
  return byLeague
}

// ── Écriture ──────────────────────────────────────────────────────────────

/** Pose le marqueur de clôture. Idempotent : la date de première clôture est gardée. */
export async function markSeasonClosed(season: number): Promise<void> {
  const supabase = createServiceClient()
  const { error } = await supabase
    .from('season_closures')
    .upsert({ season }, { onConflict: 'season', ignoreDuplicates: true })

  if (error) throw error
}

/**
 * Remplace le ou les champions d'une ligue pour une saison (#269). Un recalcul
 * peut changer le champion. On ajoute d'abord les nouveaux (upsert, sans conflit
 * avec un run concurrent), puis on retire les anciens : jamais de fenêtre où la
 * ligue n'a aucun champion, jamais de doublon.
 */
export async function replaceLeagueSeasonChampions(
  leagueId:    string,
  season:      number,
  championIds: readonly string[],
): Promise<void> {
  const supabase = createServiceClient()
  if (championIds.length > 0) {
    const { error } = await supabase
      .from('league_season_champions')
      .upsert(
        championIds.map((userId) => ({ league_id: leagueId, season, user_id: userId })),
        { onConflict: 'league_id,season,user_id', ignoreDuplicates: true },
      )
    if (error) throw error
  }

  let stale = supabase
    .from('league_season_champions')
    .delete()
    .eq('league_id', leagueId)
    .eq('season', season)
  if (championIds.length > 0) stale = stale.not('user_id', 'in', `(${championIds.join(',')})`)
  const { error } = await stale
  if (error) throw error
}

/**
 * Claim atomique du push champion d'une ligue pour une saison : true pour le seul
 * appel qui insère la ligne, false ensuite (re-run, recalcul manuel, crons
 * concurrents). Claim avant envoi, comme les autres notifs.
 */
export async function claimChampionNotification(leagueId: string, season: number): Promise<boolean> {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('league_champion_notifications')
    .upsert({ league_id: leagueId, season }, { onConflict: 'league_id,season', ignoreDuplicates: true })
    .select('league_id')

  if (error) throw error
  return (data ?? []).length > 0
}
