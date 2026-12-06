import { computeSeasonScore } from './season-score'

// Clôture de saison (#268) — règles pures : quand attribuer les points WDC/WCC,
// et combien pour chaque membre. Aucun I/O (cf. docs/architecture.md).

/** GP non annulé de la saison, tel que stocké en base. */
export interface SeasonGPStatus {
  round:              number
  scoringFinalizedAt: string | null
  weekendStartsAt:    string | null
}

/** Points distribués aux pilotes par la manche finale (course + sprint). */
export interface RoundPoints {
  raceClassified: boolean
  points:         number
}

/**
 * Au-delà de ce délai après le début de son week-end, un GP encore non finalisé
 * n'est plus « en cours » mais bloqué (ex. course sans aucun score dans aucune
 * ligue) : il bloquerait la clôture de saison sans bruit, on le signale.
 */
export const GP_STUCK_AFTER_MS = 7 * 24 * 60 * 60 * 1000

// Tolérance de comparaison des totaux de points (demi-points, sommes en flottants).
const POINTS_EPSILON = 1e-6

/** Classement officiel (WDC ou WCC) après une manche. */
export interface StandingsSnapshot {
  round:       number | null
  totalPoints: number
  positions:   ReadonlyMap<string, number>
}

/** WDC + WCC d'une même manche. */
export interface ChampionshipStandings {
  drivers:      StandingsSnapshot
  constructors: StandingsSnapshot
}

/** Points de fin de saison d'un membre, prêts à écrire dans `season_scores`. */
export interface SeasonScoreEntry {
  userId:   string
  wdcScore: number
  wdcBonus: number
  wccScore: number
  wccBonus: number
}

export type SeasonCompletion =
  | { status: 'no-calendar' }
  | { status: 'gps-pending' }
  | { status: 'complete'; finalRound: number }

export type StandingsCheck = 'ok' | 'unavailable' | 'stale'

/**
 * La saison est terminée quand TOUS ses GP non annulés sont finalisés : items
 * résolus, scores définitifs, délai des commissaires écoulé (#259). Regarder le
 * seul dernier GP ne suffit pas : une séance d'un autre GP encore ouverte pourrait
 * changer le classement après l'annonce du champion, qui ne part qu'une fois.
 */
export function assessSeasonCompletion(gps: readonly SeasonGPStatus[]): SeasonCompletion {
  if (gps.length === 0) return { status: 'no-calendar' }
  if (gps.some((gp) => gp.scoringFinalizedAt === null)) return { status: 'gps-pending' }
  return { status: 'complete', finalRound: Math.max(...gps.map((gp) => gp.round)) }
}

/** GP non finalisés dont le week-end a commencé depuis plus de `GP_STUCK_AFTER_MS`. */
export function findStuckRounds(gps: readonly SeasonGPStatus[], now: number): number[] {
  return gps
    .filter((gp) => gp.scoringFinalizedAt === null
      && gp.weekendStartsAt !== null
      && now - Date.parse(gp.weekendStartsAt) > GP_STUCK_AFTER_MS)
    .map((gp) => gp.round)
    .sort((a, b) => a - b)
}

/**
 * Vérifie que les classements officiels intègrent EXACTEMENT la dernière manche.
 *
 * - `unavailable` : un classement vide (saison absente, incident Jolpica, numérotation
 *   des manches divergente). Écrire reviendrait à mettre 0 à tout le monde, ou à
 *   comparer à un total de référence nul.
 * - `stale` : le classement n'intègre pas (ou pas entièrement) la dernière manche.
 *   Jolpica annonce la nouvelle manche AVANT d'y ajouter les points (constaté à Abu
 *   Dhabi 2026) : la manche annoncée ne suffit pas. La hausse du total depuis la
 *   manche précédente doit être exactement les points distribués par la manche
 *   (course + sprint). Un sprint intégré sans la course, ou une course à 0 point,
 *   sont donc jugés correctement.
 *
 * `previous` vaut null pour une saison d'une seule manche.
 */
export function checkOfficialStandings(
  current:     ChampionshipStandings,
  previous:    ChampionshipStandings | null,
  finalRound:  number,
  roundPoints: RoundPoints,
): StandingsCheck {
  const pairs = [
    [current.drivers,      previous?.drivers],
    [current.constructors, previous?.constructors],
  ] as const
  const isEmpty = (standings: StandingsSnapshot | undefined) => standings !== undefined && standings.positions.size === 0
  if (pairs.some(([standings, before]) => isEmpty(standings) || isEmpty(before))) return 'unavailable'
  if (!roundPoints.raceClassified) return 'stale'

  const includesFinalRound = ([standings, before]: (typeof pairs)[number]) =>
    standings.round === finalRound
    && Math.abs(standings.totalPoints - (before?.totalPoints ?? 0) - roundPoints.points) < POINTS_EPSILON
  return pairs.every(includesFinalRound) ? 'ok' : 'stale'
}

/**
 * Points WDC/WCC de chaque membre d'une ligue. Les pronos saison sont globaux
 * (un par joueur, toutes ligues confondues) : un membre sans prono marque 0.
 */
export function computeLeagueSeasonScores(
  memberIds:            readonly string[],
  wdcPredictions:       ReadonlyMap<string, string[]>,
  wccPredictions:       ReadonlyMap<string, string[]>,
  driverPositions:      ReadonlyMap<string, number>,
  constructorPositions: ReadonlyMap<string, number>,
): SeasonScoreEntry[] {
  const scoreOf = (entries: string[] | undefined, positions: ReadonlyMap<string, number>) =>
    entries && entries.length > 0 ? computeSeasonScore(entries, positions) : { score: 0, bonus: 0 }

  return memberIds.map((userId) => {
    const wdc = scoreOf(wdcPredictions.get(userId), driverPositions)
    const wcc = scoreOf(wccPredictions.get(userId), constructorPositions)
    return { userId, wdcScore: wdc.score, wdcBonus: wdc.bonus, wccScore: wcc.score, wccBonus: wcc.bonus }
  })
}
