import 'server-only'
import { fetchDriverStandings, fetchConstructorStandings } from '@/lib/f1/jolpica'
import { getAllSeasonPredictions } from '@/lib/data/season-predictions'
import { upsertSeasonScores } from '@/lib/data/scores'
import {
  claimChampionNotification,
  getSeasonGPs,
  getSeasonRosters,
  getSeasonScoreRows,
  getSeasonTotals,
  isSeasonClosed,
  markSeasonClosed,
  type LeagueRoster,
} from '@/lib/data/season-closure'
import {
  assessSeasonCompletion,
  checkOfficialStandings,
  computeLeagueSeasonScores,
  type ChampionshipStandings,
} from '@/lib/scoring/season-closure'
import { isQuietHour } from '@/lib/scoring/finalization'
import { buildStandings } from '@/lib/leagues/standings'
import { buildChampionPush, selectChampions } from '@/lib/leagues/champions'
import { isPushConfigured, sendPushToUsers } from '@/lib/push/send'

// Clôture de saison (#268) : points WDC/WCC de tous les membres, push « champion »
// par ligue, puis marqueur de saison. Appelée par le cron de scoring une fois tous
// les GP finalisés, et par /api/scores/season pour un recalcul manuel.

export type SeasonClosureOutcome =
  | {
      status:              'closed'
      leaguesScored:       number
      championsAnnounced:  number
      totalWdcPredictions: number
      totalWccPredictions: number
    }
  | {
      status:
        | 'already-closed'
        | 'no-calendar'
        | 'gps-pending'
        | 'quiet-hours'
        | 'standings-unavailable'
        | 'standings-stale'
    }

export interface CloseSeasonOptions {
  /**
   * Appel manuel : recalcule même une saison déjà clôturée, et ignore la pause de
   * nuit. Le push champion reste dédoublonné (jamais renvoyé).
   */
  force?: boolean
  now?:   number
}

export async function closeSeason(
  season: number,
  { force = false, now = Date.now() }: CloseSeasonOptions = {},
): Promise<SeasonClosureOutcome> {
  // Passe à chaque run du cron : une ou deux lectures légères, aucun appel Jolpica
  // tant que la saison n'est pas terminée ou une fois qu'elle est clôturée.
  if (!force && (await isSeasonClosed(season))) return { status: 'already-closed' }

  const completion = assessSeasonCompletion(await getSeasonGPs(season))
  if (completion.status !== 'complete') return { status: completion.status }

  // Le push champion ne part pas la nuit (comme les push de fin de GP) : le cron
  // réessaie au matin.
  if (!force && isQuietHour(now)) return { status: 'quiet-hours' }

  const { finalRound } = completion
  const [current, previous] = await Promise.all([
    fetchChampionship(season, finalRound),
    finalRound > 1 ? fetchChampionship(season, finalRound - 1) : null,
  ])
  const standingsCheck = checkOfficialStandings(current, previous, finalRound)
  if (standingsCheck !== 'ok') {
    // Ne survient qu'une fois tous les GP finalisés : un blocage prolongé doit se voir.
    console.warn(`[season-closure] ${season} : classements officiels ${standingsCheck} (manche ${finalRound}), réessai au prochain passage`)
    return { status: standingsCheck === 'stale' ? 'standings-stale' : 'standings-unavailable' }
  }

  const [wdcPredictions, wccPredictions, rosters] = await Promise.all([
    getAllSeasonPredictions(season, 'wdc'),
    getAllSeasonPredictions(season, 'wcc'),
    getSeasonRosters(season),
  ])

  await Promise.all(
    [...rosters].map(([leagueId, roster]) =>
      upsertSeasonScores(
        leagueId,
        season,
        computeLeagueSeasonScores(
          roster.members.map((member) => member.user_id),
          wdcPredictions,
          wccPredictions,
          current.drivers.positions,
          current.constructors.positions,
        ),
      ),
    ),
  )

  const championsAnnounced = await announceChampions(season, rosters)

  // Marqueur en dernier : si une étape plante, le run suivant reprend tout. Le
  // calcul est idempotent (UPSERT) et le push champion dédoublonné par ligue.
  await markSeasonClosed(season)

  return {
    status:              'closed',
    leaguesScored:       rosters.size,
    championsAnnounced,
    totalWdcPredictions: wdcPredictions.size,
    totalWccPredictions: wccPredictions.size,
  }
}

async function fetchChampionship(season: number, round: number): Promise<ChampionshipStandings> {
  const [drivers, constructors] = await Promise.all([
    fetchDriverStandings(season, round),
    fetchConstructorStandings(season, round),
  ])
  return { drivers, constructors }
}

async function announceChampions(
  season:  number,
  rosters: ReadonlyMap<string, LeagueRoster>,
): Promise<number> {
  // Sans VAPID, aucun push ne peut partir : ne pas brûler les claims.
  if (!isPushConfigured() || rosters.size === 0) return 0

  const [scoreRows, totals] = await Promise.all([
    getSeasonScoreRows(season),
    getSeasonTotals(season),
  ])

  let announced = 0
  for (const [leagueId, roster] of rosters) {
    // Ligue où personne n'a marqué : pas de champion, rien à annoncer.
    const standings = buildStandings(roster.members, scoreRows.get(leagueId) ?? [], totals.get(leagueId) ?? [])
    if (selectChampions(standings).length === 0) continue
    // Claim avant envoi : jamais deux annonces, quitte à en perdre une si l'envoi échoue.
    if (!(await claimChampionNotification(leagueId, season))) continue
    await sendPushToUsers(
      roster.members.map((member) => member.user_id),
      buildChampionPush({ id: leagueId, name: roster.name }, season),
    )
    announced++
  }
  return announced
}
