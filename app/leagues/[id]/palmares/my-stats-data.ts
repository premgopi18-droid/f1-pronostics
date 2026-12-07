import 'server-only'
import { createClient } from '@/lib/supabase'
import { fetchAllPaged } from '@/lib/data/fetch-all-paged'
import { DEFAULT_TEAM_COLOR, TEAM_COLORS } from '@/lib/f1/team-colors'
import { isUuid } from '@/lib/uuid'
import type { BreakdownEntry, SessionType } from '@/lib/scoring/types'
import type { ProfileSummary } from '@/lib/leagues/standings'
import type { PersonalItemRow, PersonalSessionRow, PersonalStatsInput, RivalScoreRow } from '@/lib/leagues/personal-stats'
import type { PersonalStatsLookups } from '@/lib/leagues/personal-stats-view'

// « Mes stats » du palmarès (#280) — lecture des données du seul joueur qui regarde,
// avec le client cookie. Rien sur les pronos des autres : ses propres scores, son
// meilleur tour, et les items révélés (résolus) qu'il a joués ou subis. Seule
// exception, pour chiffrer ses attaques annulées par un bouclier (#287) : les
// scores de leurs cibles sur les séances visées, déjà scorées.

export interface PersonalStatsData {
  input:   PersonalStatsInput
  lookups: Omit<PersonalStatsLookups, 'profile'>
}

/** Une séance non jouée ne compte pas : seuls les types connus sont gardés. */
const SESSION_TYPES = new Set<string>(['sprint_qualifying', 'sprint_race', 'qualifying', 'race'])

const isSessionType = (value: string): value is SessionType => SESSION_TYPES.has(value)

/**
 * Lecture cosmétique : en cas d'erreur, la section « Mes stats » est masquée
 * (`null`) plutôt que de faire tomber tout le palmarès.
 */
export async function loadPersonalStatsData(leagueId: string, userId: string): Promise<PersonalStatsData | null> {
  if (!isUuid(userId)) return null
  try {
    return await readPersonalStatsData(leagueId, userId)
  } catch (error) {
    console.error('[palmares] lecture de « Mes stats » impossible', error)
    return null
  }
}

async function readPersonalStatsData(leagueId: string, userId: string): Promise<PersonalStatsData> {
  const supabase = await createClient()

  const [scores, fastestLaps, items] = await Promise.all([
    fetchAllPaged((from, to) =>
      supabase
        .from('scores')
        .select('id, season, base_score, final_score, exact_positions, breakdown, sessions!session_id ( id, type, grands_prix!gp_id ( id, name, round, scoring_finalized_at ) )')
        .eq('league_id', leagueId)
        .eq('user_id', userId)
        .order('id')
        .range(from, to),
    ),
    fetchAllPaged((from, to) =>
      supabase
        .from('fastest_lap_predictions')
        .select('id, session_id, drivers!driver_id ( code )')
        .eq('user_id', userId)
        .order('id')
        .range(from, to),
    ),
    // Items révélés seulement : ceux du joueur (lisibles avant résolution par la RLS)
    // sont filtrés explicitement, comme ceux des autres.
    fetchAllPaged((from, to) =>
      supabase
        .from('items_played')
        .select('id, season, gp_id, user_id, item_type, payload, was_shielded, points_delta_actor, points_delta_target')
        .eq('league_id', leagueId)
        .not('resolved_at', 'is', null)
        .or(`user_id.eq.${userId},payload->>target_user_id.eq.${userId}`)
        .order('id')
        .range(from, to),
    ),
  ])

  const seasons = [...new Set([...scores.map((score) => score.season), ...items.map((item) => item.season)])]

  // Écurie de chaque pilote : celle de la course du GP, sinon celle de la saison.
  const teamData = seasons.length === 0
    ? Promise.resolve([[], [], []] as const)
    : Promise.all([
        fetchAllPaged((from, to) =>
          supabase
            .from('session_results')
            .select('id, constructor_code, drivers!driver_id ( code ), sessions!inner ( gp_id, type )')
            .in('season', seasons)
            .eq('sessions.type', 'race')
            .order('id')
            .range(from, to),
        ),
        fetchAllPaged((from, to) =>
          supabase
            .from('drivers')
            .select('id, code, last_name, season, constructors!constructor_id ( code )')
            .in('season', seasons)
            .order('id')
            .range(from, to),
        ),
        fetchAllPaged((from, to) =>
          supabase
            .from('constructors')
            .select('id, code, name, season')
            .in('season', seasons)
            .order('id')
            .range(from, to),
        ),
      ])
  const [[raceResults, drivers, constructors], rivalScores] = await Promise.all([
    teamData,
    readShieldedTargetScores(supabase, leagueId, userId, items),
  ])

  const fastestLapBySession = new Map(
    fastestLaps.flatMap((row) => (row.drivers ? [[row.session_id, row.drivers.code] as const] : [])),
  )

  const sessions: PersonalSessionRow[] = scores.flatMap((score) => {
    const session = score.sessions
    const gp = session?.grands_prix
    if (!session || !gp || !isSessionType(session.type)) return []
    // Frontière JSONB : `breakdown` est écrit par upsertBaseScores (BreakdownEntry[]).
    const breakdown = ((score.breakdown ?? []) as unknown as BreakdownEntry[])
      .map((entry) => ({ code: entry.code, pts: entry.pts }))
    return [{
      season:           score.season,
      gpId:             gp.id,
      gpName:           gp.name,
      gpRound:          gp.round,
      gpFinalized:      gp.scoring_finalized_at !== null,
      sessionType:      session.type,
      finalScore:       score.final_score,
      baseScore:        score.base_score,
      exactPositions:   score.exact_positions,
      breakdown,
      fastestLapDriver: session.type === 'race' ? fastestLapBySession.get(session.id) ?? null : null,
    }]
  })

  const personalItems: PersonalItemRow[] = items.map((item) => {
    const payload = (item.payload ?? {}) as Record<string, unknown>
    return {
      season:          item.season,
      gpId:            item.gp_id,
      actorId:         item.user_id,
      targetId:        typeof payload.target_user_id === 'string' ? payload.target_user_id : null,
      itemType:        item.item_type,
      driverCode:      typeof payload.driver_code === 'string' ? payload.driver_code : null,
      constructorCode: typeof payload.constructor_code === 'string' ? payload.constructor_code : null,
      sessionType:     typeof payload.session_type === 'string' ? payload.session_type : null,
      wasShielded:     item.was_shielded ?? false,
      deltaActor:      item.points_delta_actor ?? 0,
      deltaTarget:     item.points_delta_target ?? 0,
    }
  })

  const raceTeam = new Map<string, string>()
  for (const result of raceResults) {
    if (result.constructor_code && result.drivers) {
      raceTeam.set(`${result.sessions.gp_id}:${result.drivers.code}`, result.constructor_code)
    }
  }
  const seasonTeam = new Map<string, string>()
  // Nom et écurie les plus récents d'un pilote, pour l'affichage.
  const latestDriver = new Map<string, { season: number; lastName: string; teamCode: string | null }>()
  for (const driver of drivers) {
    const teamCode = driver.constructors?.code ?? null
    if (teamCode) seasonTeam.set(`${driver.season}:${driver.code}`, teamCode)
    const known = latestDriver.get(driver.code)
    if (!known || driver.season > known.season) {
      latestDriver.set(driver.code, { season: driver.season, lastName: driver.last_name, teamCode })
    }
  }
  const latestTeamName = new Map<string, { season: number; name: string }>()
  for (const constructor of constructors) {
    const known = latestTeamName.get(constructor.code)
    if (!known || constructor.season > known.season) latestTeamName.set(constructor.code, { season: constructor.season, name: constructor.name })
  }

  const teamColor = (code: string) => TEAM_COLORS[code] ?? DEFAULT_TEAM_COLOR

  return {
    input: {
      viewerId: userId,
      sessions,
      items:    personalItems,
      rivalScores,
      teamOf:   (season, gpId, code) => raceTeam.get(`${gpId}:${code}`) ?? seasonTeam.get(`${season}:${code}`) ?? null,
    },
    lookups: {
      driverName:  (code) => latestDriver.get(code)?.lastName ?? code,
      // Vue d'une saison : l'écurie de cette saison-là ; « Toutes » : la plus récente.
      driverColor: (code, season) => {
        const teamCode = (season !== null ? seasonTeam.get(`${season}:${code}`) : undefined) ?? latestDriver.get(code)?.teamCode
        return teamCode ? teamColor(teamCode) : DEFAULT_TEAM_COLOR
      },
      teamName:  (code) => latestTeamName.get(code)?.name ?? code,
      teamColor,
    },
  }
}

/**
 * Scores des cibles des attaques du joueur annulées par un bouclier (#287), pour
 * chiffrer ce qu'elles auraient pris. Séances déjà scorées et items déjà révélés
 * uniquement : rien qui ne soit visible ailleurs dans la ligue.
 */
async function readShieldedTargetScores(
  supabase: Awaited<ReturnType<typeof createClient>>,
  leagueId: string,
  userId:   string,
  items:    readonly { user_id: string; gp_id: string | null; payload: unknown; was_shielded: boolean | null }[],
): Promise<RivalScoreRow[]> {
  const targetedKey = (target: string, gpId: string, sessionType: string) => `${target}:${gpId}:${sessionType}`
  const shielded = items.flatMap((item) => {
    const payload = item.payload as Record<string, unknown> | null
    const target = payload?.target_user_id
    const sessionType = payload?.session_type
    return item.user_id === userId && item.was_shielded && item.gp_id
      && typeof target === 'string' && isUuid(target) && typeof sessionType === 'string'
      ? [{ target, gpId: item.gp_id, key: targetedKey(target, item.gp_id, sessionType) }]
      : []
  })
  if (shielded.length === 0) return []
  const targeted = new Set(shielded.map((attack) => attack.key))
  const rows = await fetchAllPaged((from, to) =>
    supabase
      .from('scores')
      .select('id, user_id, base_score, breakdown, sessions!inner ( gp_id, type )')
      .eq('league_id', leagueId)
      .in('user_id', [...new Set(shielded.map((attack) => attack.target))])
      .in('sessions.gp_id', [...new Set(shielded.map((attack) => attack.gpId))])
      .order('id')
      .range(from, to),
  )
  // La requête croise cibles et GP : on ne garde que les séances vraiment visées.
  return rows
    .filter((row) => targeted.has(targetedKey(row.user_id, row.sessions.gp_id, row.sessions.type)))
    .map((row) => ({
      userId:      row.user_id,
      gpId:        row.sessions.gp_id,
      sessionType: row.sessions.type,
      baseScore:   row.base_score,
      // Frontière JSONB : `breakdown` est écrit par upsertBaseScores (BreakdownEntry[]).
      breakdown:   ((row.breakdown ?? []) as unknown as BreakdownEntry[]).map((entry) => ({ code: entry.code, pts: entry.pts })),
    }))
}

/** Profil d'un rival, depuis les membres de la ligue (toutes saisons). */
export function profileLookup(members: readonly { user_id: string; profile: ProfileSummary }[]) {
  const profiles = new Map(members.map((member) => [member.user_id, member.profile]))
  return (userId: string): ProfileSummary => profiles.get(userId) ?? { pseudo: '?', avatarKey: null, avatarUrl: null }
}
