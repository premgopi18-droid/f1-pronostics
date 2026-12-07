import type { SessionType } from '@/lib/scoring/types'
import { blockedDriverPoints, wildCardStolenPoints } from '@/lib/scoring/attack-effects'

// « Mes stats » du palmarès (#280) — stats individuelles du joueur qui regarde,
// logique pure. La page fournit ses séances scorées (verrouillées) et les items
// révélés de la ligue (et, pour chiffrer les attaques annulées par un bouclier,
// les scores de leurs cibles) ; rien ici ne lit la base.

/** Un pilote (ou une écurie) n'est jugé « peu rentable » qu'à partir de ce nombre de pronos. */
export const MIN_PICKS_FOR_PROFITABILITY = 5

/** Items dont les points se rattachent à un pilote (son code dans le payload). */
const DRIVER_BONUS_ITEMS = new Set(['dnf_prediction', 'underdog_top5'])
/** Items dont les points se rattachent à une écurie. */
const TEAM_BONUS_ITEMS = new Set(['no_points_team'])
/** Item qui retire à la cible les points de position d'un pilote : déduits de ce pilote. */
const BLOCK_ITEM = 'block_driver'
/** Item qui vole la moitié des points d'une séance à la cible. */
const WILD_CARD_ITEM = 'wild_card'
/** Items qui prennent des points à un autre joueur (ennemi / adversaire). */
const ATTACK_ITEMS = new Set([BLOCK_ITEM, WILD_CARD_ITEM])

/** Une séance scorée du joueur, avec le détail des points par pilote prédit. */
export interface PersonalSessionRow {
  season:      number
  gpId:        string
  gpName:      string
  /** Manche du GP dans sa saison : départage du meilleur GP (le plus récent l'emporte). */
  gpRound:     number
  gpFinalized: boolean
  sessionType: SessionType
  finalScore:  number
  baseScore:   number
  /** Positions exactes enregistrées (même source que le départage du classement). */
  exactPositions: number
  breakdown:   readonly { code: string; pts: number }[]
  /** Pilote choisi pour le meilleur tour de cette séance (course), s'il y en a un. */
  fastestLapDriver: string | null
}

/** Un item révélé (résolu) de la ligue, joué par le joueur ou contre lui. */
export interface PersonalItemRow {
  season:          number
  gpId:            string | null
  actorId:         string
  targetId:        string | null
  itemType:        string
  driverCode:      string | null
  constructorCode: string | null
  /** Séance visée par un item à séance (Bloquer, Wild Card…). */
  sessionType:     string | null
  /** Attaque annulée par le bouclier de sa cible (#287). */
  wasShielded:     boolean
  deltaActor:      number
  deltaTarget:     number
}

/** Score d'un rival sur une séance : sert à chiffrer une attaque du joueur annulée par son bouclier. */
export interface RivalScoreRow {
  userId:      string
  gpId:        string
  sessionType: string
  baseScore:   number
  breakdown:   readonly { code: string; pts: number }[]
}

export interface PersonalStatsInput {
  viewerId: string
  sessions: readonly PersonalSessionRow[]
  items:    readonly PersonalItemRow[]
  /** Scores des cibles des attaques du joueur annulées par un bouclier. */
  rivalScores: readonly RivalScoreRow[]
  /** Écurie d'un pilote sur un GP (résultats du GP, sinon line-up, sinon saison). */
  teamOf:   (season: number, gpId: string, driverCode: string) => string | null
}

export type StatsPeriod = number | 'all'

/** Ce qu'un pilote ou une écurie a rapporté. */
export interface Contribution {
  code:             string
  points:           number
  /** Pronos de position qui l'incluaient (le meilleur tour n'en est pas un). */
  picks:            number
  fastestLapPoints: number
  itemPoints:       number
  /** Points de position perdus parce qu'un adversaire a bloqué ce pilote (déjà retirés de `points`). */
  blockedPoints:    number
}

export interface BestGp {
  gpId:     string
  gpName:   string
  season:   number
  round:    number
  /** Total du GP, items compris. */
  points:   number
  /** Points de pronostic par type de séance (dans l'ordre du week-end), hors items. */
  bySession: { type: SessionType; points: number }[]
  /** Effet net des items sur le GP (bonus, vols, blocages subis…). */
  itemPoints: number
}

/** Bilan des attaques entre le joueur et un rival, dans un sens (#287). */
export interface Rival {
  userId:    string
  /** Points vraiment pris (ce qui a compté au classement). */
  cost:      number
  /** Points qu'auraient pris les attaques annulées par un bouclier. */
  cancelled: number
  /** Coût réel + points annulés. */
  attempted: number
  /** Toutes les attaques, annulées ou sans effet comprises. */
  attacks:   number
  /** Nombre d'attaques par type d'item. */
  byItem:    { itemType: string; count: number }[]
}

/** Positions exactes de la période, et positions pronostiquées (base du taux). */
export interface ExactPositions {
  count:     number
  predicted: number
}

export interface PersonalStats {
  exactPositions: ExactPositions | null
  bestGp:      BestGp | null
  bestDriver:  Contribution | null
  bestTeam:    Contribution | null
  worstDriver: Contribution | null
  worstTeam:   Contribution | null
  /** Celui qui t'a le plus coûté. */
  enemy:       Rival | null
  /** Celui à qui tu as le plus coûté. */
  adversary:   Rival | null
  /** Celui qui a tenté de te prendre le plus, boucliers compris ; seulement s'il n'est pas déjà `enemy`. */
  traitor:     Rival | null
  /** Celui à qui tu as tenté de prendre le plus ; seulement s'il n'est pas déjà `adversary`. */
  prey:        Rival | null
  /** Au moins une attaque reçue / lancée sur la période, même annulée ou sans effet (messages vides). */
  attackedBy:     boolean
  attackedOthers: boolean
}

const SESSION_ORDER: readonly SessionType[] = ['sprint_qualifying', 'sprint_race', 'qualifying', 'race']

/** Périodes proposées : toutes saisons, puis chaque saison jouée (la plus récente d'abord). */
export function statsPeriods(sessions: readonly Pick<PersonalSessionRow, 'season'>[]): StatsPeriod[] {
  const seasons = [...new Set(sessions.map((session) => session.season))].sort((a, b) => b - a)
  return ['all', ...seasons]
}

export function buildPersonalStats(input: PersonalStatsInput, period: StatsPeriod): PersonalStats {
  const inPeriod = <Row extends { season: number }>(row: Row) => period === 'all' || row.season === period
  const sessions = input.sessions.filter(inPeriod)
  const items = input.items.filter(inPeriod)

  const drivers = new Map<string, Contribution>()
  const teams = new Map<string, Contribution>()
  const add = (map: Map<string, Contribution>, code: string | null, change: Partial<Contribution>) => {
    if (!code) return
    const entry = map.get(code) ?? { code, points: 0, picks: 0, fastestLapPoints: 0, itemPoints: 0, blockedPoints: 0 }
    entry.points           += change.points ?? 0
    entry.picks            += change.picks ?? 0
    entry.fastestLapPoints += change.fastestLapPoints ?? 0
    entry.itemPoints       += change.itemPoints ?? 0
    entry.blockedPoints    += change.blockedPoints ?? 0
    map.set(code, entry)
  }

  for (const session of sessions) {
    for (const entry of session.breakdown) {
      const team = input.teamOf(session.season, session.gpId, entry.code)
      add(drivers, entry.code, { points: entry.pts, picks: 1 })
      add(teams, team, { points: entry.pts, picks: 1 })
    }
    // Bonus du meilleur tour : la part du score de base hors positions.
    const positionPoints = session.breakdown.reduce((sum, entry) => sum + entry.pts, 0)
    const fastestLapPoints = session.baseScore - positionPoints
    if (session.fastestLapDriver && fastestLapPoints > 0) {
      const team = input.teamOf(session.season, session.gpId, session.fastestLapDriver)
      add(drivers, session.fastestLapDriver, { points: fastestLapPoints, fastestLapPoints })
      add(teams, team, { points: fastestLapPoints, fastestLapPoints })
    }
  }

  for (const item of items) {
    // Pilote bloqué par un adversaire : ses points de position n'ont pas été gardés.
    if (item.itemType === BLOCK_ITEM && item.targetId === input.viewerId && item.actorId !== input.viewerId
      && item.deltaTarget < 0 && item.driverCode) {
      const team = item.gpId ? input.teamOf(item.season, item.gpId, item.driverCode) : null
      add(drivers, item.driverCode, { points: item.deltaTarget, blockedPoints: -item.deltaTarget })
      add(teams, team, { points: item.deltaTarget, blockedPoints: -item.deltaTarget })
    }
    if (item.actorId !== input.viewerId || item.deltaActor === 0) continue
    if (DRIVER_BONUS_ITEMS.has(item.itemType) && item.driverCode) {
      const team = item.gpId ? input.teamOf(item.season, item.gpId, item.driverCode) : null
      add(drivers, item.driverCode, { points: item.deltaActor, itemPoints: item.deltaActor })
      add(teams, team, { points: item.deltaActor, itemPoints: item.deltaActor })
    }
    if (TEAM_BONUS_ITEMS.has(item.itemType)) {
      add(teams, item.constructorCode, { points: item.deltaActor, itemPoints: item.deltaActor })
    }
  }

  const scoreOf = scoreLookup(input)
  const receivedRivals = rivalBalances(
    items.filter((item) => item.targetId === input.viewerId && item.actorId !== input.viewerId),
    (item) => item.actorId,
    scoreOf,
  )
  const dealtRivals = rivalBalances(
    items.filter((item) => item.actorId === input.viewerId && item.targetId !== null && item.targetId !== input.viewerId),
    (item) => item.targetId!,
    scoreOf,
  )
  const received = rivalPair(receivedRivals)
  const dealt = rivalPair(dealtRivals)

  return {
    exactPositions: exactPositions(sessions),
    bestGp:      bestGp(sessions),
    bestDriver:  mostPoints(drivers),
    bestTeam:    mostPoints(teams),
    worstDriver: leastProfitable(drivers),
    worstTeam:   leastProfitable(teams),
    enemy:       received.costliest,
    adversary:   dealt.costliest,
    traitor:     received.sneakiest,
    prey:        dealt.sneakiest,
    attackedBy:     receivedRivals.length > 0,
    attackedOthers: dealtRivals.length > 0,
  }
}

/** Positions exactes de la période ; `null` sans aucune position pronostiquée. */
function exactPositions(sessions: readonly PersonalSessionRow[]): ExactPositions | null {
  const predicted = sessions.reduce((sum, session) => sum + session.breakdown.length, 0)
  if (predicted === 0) return null
  return { count: sessions.reduce((sum, session) => sum + session.exactPositions, 0), predicted }
}

/** Meilleur GP : GP finalisés uniquement (scores définitifs, items compris). */
function bestGp(sessions: readonly PersonalSessionRow[]): BestGp | null {
  const byGp = new Map<string, BestGp>()
  for (const session of sessions) {
    if (!session.gpFinalized) continue
    const gp = byGp.get(session.gpId)
      ?? { gpId: session.gpId, gpName: session.gpName, season: session.season, round: session.gpRound, points: 0, bySession: [], itemPoints: 0 }
    gp.points     += session.finalScore
    gp.itemPoints += session.finalScore - session.baseScore
    gp.bySession.push({ type: session.sessionType, points: session.baseScore })
    byGp.set(session.gpId, gp)
  }
  // À égalité de points, le GP le plus récent (comme les records de la ligue).
  const [best] = [...byGp.values()]
    .filter((gp) => gp.points > 0)
    .sort((a, b) => b.points - a.points || b.season - a.season || b.round - a.round)
  if (!best) return null
  best.bySession.sort((a, b) => SESSION_ORDER.indexOf(a.type) - SESSION_ORDER.indexOf(b.type))
  return best
}

/** Celui qui a rapporté le plus ; à égalité, le plus souvent choisi, puis l'ordre alphabétique. */
function mostPoints(map: ReadonlyMap<string, Contribution>): Contribution | null {
  return [...map.values()]
    .filter((entry) => entry.points > 0)
    .sort((a, b) => b.points - a.points || b.picks - a.picks || a.code.localeCompare(b.code))[0] ?? null
}

/** Le moins de points par prono, parmi ceux choisis au moins MIN_PICKS_FOR_PROFITABILITY fois. */
function leastProfitable(map: ReadonlyMap<string, Contribution>): Contribution | null {
  return [...map.values()]
    .filter((entry) => entry.picks >= MIN_PICKS_FOR_PROFITABILITY)
    .sort((a, b) => a.points / a.picks - b.points / b.picks || b.picks - a.picks || a.code.localeCompare(b.code))[0] ?? null
}

/** Score d'un joueur sur une séance (base et détail par pilote), s'il en a un. */
type ScoreLookup = (userId: string, gpId: string, sessionType: string) => Pick<RivalScoreRow, 'baseScore' | 'breakdown'> | null

/** Scores connus : ceux du joueur (attaques subies) et ceux des cibles de ses attaques annulées. */
function scoreLookup(input: PersonalStatsInput): ScoreLookup {
  const key = (userId: string, gpId: string, sessionType: string) => `${userId}:${gpId}:${sessionType}`
  const scores = new Map<string, Pick<RivalScoreRow, 'baseScore' | 'breakdown'>>()
  for (const session of input.sessions) scores.set(key(input.viewerId, session.gpId, session.sessionType), session)
  for (const score of input.rivalScores) scores.set(key(score.userId, score.gpId, score.sessionType), score)
  return (userId, gpId, sessionType) => scores.get(key(userId, gpId, sessionType)) ?? null
}

/**
 * Ce qu'une attaque annulée par un bouclier aurait pris, avec les formules du moteur,
 * chiffrée seule (comme si c'était la seule attaque sur cette séance) : Wild Card sur
 * le score de base de la cible, Bloquer sur les points du pilote visé. Une Wild Card
 * annulée en même temps qu'un blocage annulé sur la même séance n'en tient donc pas
 * compte : les attaques des autres joueurs sur une cible ne sont pas lues ici.
 */
export function cancelledPoints(item: PersonalItemRow, scoreOf: ScoreLookup): number {
  if (!item.wasShielded || !item.gpId || !item.sessionType || !item.targetId) return 0
  const score = scoreOf(item.targetId, item.gpId, item.sessionType)
  if (!score) return 0
  if (item.itemType === WILD_CARD_ITEM) return wildCardStolenPoints(score.baseScore)
  if (item.itemType === BLOCK_ITEM && item.driverCode) return blockedDriverPoints(score.breakdown, item.driverCode)
  return 0
}

/** Bilan des attaques par rival, dans un sens (reçues ou lancées). */
function rivalBalances(
  items:       readonly PersonalItemRow[],
  counterpart: (item: PersonalItemRow) => string,
  scoreOf:     ScoreLookup,
): Rival[] {
  const rivals = new Map<string, { cost: number; cancelled: number; byItem: Map<string, number> }>()
  for (const item of items) {
    if (!ATTACK_ITEMS.has(item.itemType)) continue
    const userId = counterpart(item)
    const rival = rivals.get(userId) ?? { cost: 0, cancelled: 0, byItem: new Map<string, number>() }
    rival.cost      += item.wasShielded ? 0 : Math.max(0, -item.deltaTarget)
    rival.cancelled += cancelledPoints(item, scoreOf)
    rival.byItem.set(item.itemType, (rival.byItem.get(item.itemType) ?? 0) + 1)
    rivals.set(userId, rival)
  }
  return [...rivals].map(([userId, rival]) => ({
    userId,
    cost:      rival.cost,
    cancelled: rival.cancelled,
    attempted: rival.cost + rival.cancelled,
    attacks:   [...rival.byItem.values()].reduce((sum, count) => sum + count, 0),
    byItem:    [...rival.byItem]
      .map(([itemType, count]) => ({ itemType, count }))
      .sort((a, b) => b.count - a.count || a.itemType.localeCompare(b.itemType)),
  }))
}

/** Ordre stable, indépendant de l'ordre de lecture en base. */
const byUserId = (a: Rival, b: Rival) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0)
/** Le plus de points vraiment pris, puis le plus d'attaques. */
const byCost = (a: Rival, b: Rival) => b.cost - a.cost || b.attacks - a.attacks || byUserId(a, b)
/** Le plus de points tentés, puis vraiment pris, puis le plus d'attaques. */
const byAttempt = (a: Rival, b: Rival) => b.attempted - a.attempted || byCost(a, b)

/**
 * Le rival qui a le plus coûté, et le plus « sournois » (le plus tenté, boucliers
 * compris) s'il est un autre joueur. Avec ces départages, un sournois distinct a
 * forcément des points annulés : sa carte n'apparaît que quand un bouclier a joué.
 */
function rivalPair(rivals: readonly Rival[]): { costliest: Rival | null; sneakiest: Rival | null } {
  const costliest = rivals.filter((rival) => rival.cost > 0).sort(byCost)[0] ?? null
  const sneakiest = rivals.filter((rival) => rival.attempted > 0).sort(byAttempt)[0] ?? null
  return { costliest, sneakiest: sneakiest && sneakiest.userId !== costliest?.userId ? sneakiest : null }
}
