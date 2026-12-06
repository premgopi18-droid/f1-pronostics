import { computeSeasonScore } from './season-score'

// Clôture de saison (#268) — règles pures : quand attribuer les points WDC/WCC,
// et combien pour chaque membre. Aucun I/O (cf. docs/architecture.md).

/** GP non annulé de la saison, tel que stocké en base. */
export interface SeasonGPStatus {
  round:              number
  scoringFinalizedAt: string | null
}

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

/**
 * Vérifie que les classements officiels intègrent bien la dernière course.
 *
 * - `unavailable` : un classement vide (saison absente, incident Jolpica). Écrire
 *   reviendrait à mettre 0 à tout le monde.
 * - `stale` : un classement qui n'intègre pas encore la dernière course. Jolpica
 *   annonce la nouvelle manche AVANT d'y ajouter les points (constaté à Abu Dhabi
 *   2026), donc la manche annoncée ne suffit pas : une course distribue toujours
 *   des points, le total doit avoir augmenté depuis la manche précédente.
 *   `previous` vaut null pour une saison d'une seule manche.
 */
export function checkOfficialStandings(
  current:    ChampionshipStandings,
  previous:   ChampionshipStandings | null,
  finalRound: number,
): StandingsCheck {
  const pairs = [
    [current.drivers,      previous?.drivers],
    [current.constructors, previous?.constructors],
  ] as const
  if (pairs.some(([standings]) => standings.positions.size === 0)) return 'unavailable'

  const isUpToDate = ([standings, before]: (typeof pairs)[number]) =>
    standings.round === finalRound && standings.totalPoints > (before?.totalPoints ?? 0)
  return pairs.every(isUpToDate) ? 'ok' : 'stale'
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
