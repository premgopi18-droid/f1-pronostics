import 'server-only'
import { fetchConstructorStandings, fetchDriverStandings, fetchRoundPointsAwarded } from '@/lib/f1/jolpica'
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
  replaceLeagueSeasonChampions,
  type LeagueRoster,
} from '@/lib/data/season-closure'
import {
  assessSeasonCompletion,
  checkOfficialStandings,
  computeLeagueSeasonScores,
  findStuckRounds,
  type ChampionshipStandings,
} from '@/lib/scoring/season-closure'
import { isQuietHour } from '@/lib/scoring/finalization'
import { buildStandings } from '@/lib/leagues/standings'
import { buildChampionPush, selectChampions } from '@/lib/leagues/champions'
import { isPushConfigured, prepareGroupPush } from '@/lib/push/send'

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
   * Appel manuel : recalcule même une saison déjà clôturée, ignore la pause de nuit
   * et passe outre un contrôle de fraîcheur `stale` (jamais `unavailable`). Le push
   * champion reste dédoublonné (jamais renvoyé).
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

  const gps = await getSeasonGPs(season)
  const completion = assessSeasonCompletion(gps)
  if (completion.status !== 'complete') {
    // Un GP qui ne se finalise jamais (course sans aucun score, ligne orpheline)
    // bloquerait la clôture sans bruit.
    const stuckRounds = findStuckRounds(gps, now)
    if (stuckRounds.length > 0) {
      console.warn(`[season-closure] ${season} : GP non finalisés depuis plus de 7 jours (manches ${stuckRounds.join(', ')}), clôture de saison bloquée`)
    }
    return { status: completion.status }
  }

  // Le push champion ne part pas la nuit (comme les push de fin de GP) : le cron
  // réessaie au matin.
  if (!force && isQuietHour(now)) return { status: 'quiet-hours' }

  // Deux vagues de 2 à 4 appels : Jolpica limite les rafales (4 requêtes/s).
  const { finalRound } = completion
  const [current, previous] = await Promise.all([
    fetchChampionship(season, finalRound),
    finalRound > 1 ? fetchChampionship(season, finalRound - 1) : null,
  ])
  const roundPoints = await fetchRoundPointsAwarded(season, finalRound)
  const standingsCheck = checkOfficialStandings(current, previous, finalRound, roundPoints)
  if (standingsCheck === 'unavailable' || (standingsCheck === 'stale' && !force)) {
    // Ne survient qu'une fois tous les GP finalisés : un blocage prolongé doit se voir.
    console.warn(`[season-closure] ${season} : classements officiels ${standingsCheck} (manche ${finalRound}), réessai au prochain passage`)
    return { status: standingsCheck === 'stale' ? 'standings-stale' : 'standings-unavailable' }
  }
  if (standingsCheck === 'stale') {
    // Recalcul manuel : seule issue si le contrôle ne passe jamais (ex. pénalité
    // d'écurie qui décale le total WCC). Décision humaine, on la trace.
    console.warn(`[season-closure] ${season} : classements jugés stale, clôture forcée manuellement`)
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

  // Champions de chaque ligue, d'après le classement final (points WDC/WCC compris) :
  // mémorisés pour le palmarès (#269), puis annoncés (#268).
  const championsByLeague = await computeChampions(season, rosters)
  await Promise.all(
    [...championsByLeague].map(([leagueId, championIds]) =>
      replaceLeagueSeasonChampions(leagueId, season, championIds)),
  )
  const championsAnnounced = await announceChampions(season, rosters, championsByLeague)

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

/** Champion(s) de chaque ligue (ids), liste vide si personne n'a marqué. */
async function computeChampions(
  season:  number,
  rosters: ReadonlyMap<string, LeagueRoster>,
): Promise<Map<string, string[]>> {
  if (rosters.size === 0) return new Map()
  const [scoreRows, totals] = await Promise.all([
    getSeasonScoreRows(season),
    getSeasonTotals(season),
  ])
  return new Map([...rosters].map(([leagueId, roster]) => {
    const standings = buildStandings(roster.members, scoreRows.get(leagueId) ?? [], totals.get(leagueId) ?? [])
    return [leagueId, selectChampions(standings).map((champion) => champion.user_id)]
  }))
}

async function announceChampions(
  season:            number,
  rosters:           ReadonlyMap<string, LeagueRoster>,
  championsByLeague: ReadonlyMap<string, readonly string[]>,
): Promise<number> {
  // Sans VAPID, aucun push ne peut partir : ne pas brûler les claims.
  if (!isPushConfigured()) return 0

  let announced = 0
  for (const [leagueId, roster] of rosters) {
    // Ligue où personne n'a marqué : pas de champion, rien à annoncer.
    if ((championsByLeague.get(leagueId) ?? []).length === 0) continue
    // Destinataires lus AVANT le claim : une lecture en échec lève sans brûler le
    // claim (le run suivant réessaie). Puis claim avant envoi : jamais deux annonces.
    const send = await prepareGroupPush(roster.members.map((member) => member.user_id))
    if (!(await claimChampionNotification(leagueId, season))) continue
    await send(buildChampionPush({ id: leagueId, name: roster.name }, season))
    announced++
  }
  return announced
}
