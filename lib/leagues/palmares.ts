import { buildStandings, sportingPositions, type MemberRow, type ProfileSummary, type Standing } from './standings'
import { selectChampions } from './champions'

// Palmarès d'une ligue (#269) — logique pure : saisons terminées, champions,
// tableau d'honneur, records. Aucun I/O : la page charge les lignes (client RLS).

/** Membre d'une ligue pour une saison donnée. */
export interface PalmaresMemberRow extends MemberRow {
  season: number
}

/** GP auquel se rattache un score. */
export interface PalmaresGp {
  id:        string
  name:      string
  round:     number
  finalized: boolean
}

/** Score d'une séance, rattaché à son GP. */
export interface PalmaresScoreRow {
  user_id:         string
  season:          number
  final_score:     number
  exact_positions: number
  gp:              PalmaresGp | null
}

/** Points de fin de saison (`season_scores`) : leur présence marque une saison terminée. */
export interface PalmaresSeasonTotalRow {
  user_id:  string
  season:   number
  total:    number
  /** Points du prono pilotes, bonus podium compris (wdc_score + wdc_bonus). */
  wdcTotal: number
}

export interface PalmaresInput {
  members:       readonly PalmaresMemberRow[]
  scores:        readonly PalmaresScoreRow[]
  seasonTotals:  readonly PalmaresSeasonTotalRow[]
  currentSeason: number
  /** La saison courante est clôturée pour toute l'app (intersaison, #272) : jamais d'aperçu « en cours ». */
  currentSeasonOver?: boolean
  /** GP non annulés de la saison courante (nom, manche, finalisé). */
  currentSeasonGps: readonly Omit<PalmaresGp, 'id'>[]
}

export interface SeasonOutcome {
  season:    number
  standings: Standing[]
  /** Jamais vide : une saison sans champion n'est pas retenue au palmarès. */
  champions: Standing[]
  /** Premier non-champion du classement final, null si tout le monde est champion. */
  runnerUp:  Standing | null
  /** Écart entre le champion et `runnerUp`, null sans dauphin. */
  margin:    number | null
}

export interface HonourEntry {
  userId:  string
  profile: ProfileSummary
  titles:  number
  podiums: number
}

export const RECORD_KINDS = [
  'bestGp',
  'mostExactInSeason',
  'longestWinStreak',
  'bestWdcPrediction',
  'biggestTitleMargin',
] as const
export type RecordKind = (typeof RECORD_KINDS)[number]

export interface LeagueRecord {
  kind:    RecordKind
  value:   number
  userId:  string
  profile: ProfileSummary
  season:  number
  /** GP du record (meilleur GP) ou début de la série. */
  gpName?:    string
  /** Fin de la série de GP gagnés. */
  gpEndName?: string
}

export interface CurrentSeasonPreview {
  season:      number
  podium:      Standing[]
  finalGpName: string | null
  remainingGps: number
}

export interface PalmaresView {
  /** Saisons terminées, de la plus récente à la plus ancienne. */
  closedSeasons:  SeasonOutcome[]
  /** Titres et podiums par membre, du plus titré au moins titré. */
  honours:        HonourEntry[]
  records:        LeagueRecord[]
  /** Saison courante tant qu'elle n'est pas terminée, sinon null. */
  currentSeason:  CurrentSeasonPreview | null
}

/** Nombre de places sur un podium. */
export const PODIUM_SIZE = 3
/** Une « série » de GP gagnés commence à deux victoires d'affilée. */
export const MIN_WIN_STREAK = 2

export function buildPalmares(input: PalmaresInput): PalmaresView {
  const profileByUser = new Map(input.members.map((member) => [member.user_id, member.profile]))
  const closedSeasonNumbers = [...new Set(input.seasonTotals.map((row) => row.season))].sort((a, b) => b - a)

  const standingsFor = (season: number) => buildStandings(
    input.members.filter((member) => member.season === season),
    input.scores.filter((score) => score.season === season),
    input.seasonTotals.filter((row) => row.season === season),
  )

  // Saison terminée sans champion (ligue où personne n'a marqué) : rien à afficher
  // au palmarès. Même règle que la clôture, qui n'enregistre alors aucun champion.
  const closedSeasons = closedSeasonNumbers
    .map((season) => toSeasonOutcome(season, standingsFor(season)))
    .filter((outcome) => outcome.champions.length > 0)

  // Saison terminée pour cette ligue (points de fin de saison) ou pour toute l'app
  // (ligue créée pendant l'intersaison, sans aucun point).
  const isCurrentClosed = closedSeasonNumbers.includes(input.currentSeason) || input.currentSeasonOver === true
  const hasCurrentMembers = input.members.some((member) => member.season === input.currentSeason)
  const currentSeason = !isCurrentClosed && hasCurrentMembers
    ? {
        season:       input.currentSeason,
        podium:       standingsFor(input.currentSeason).slice(0, PODIUM_SIZE),
        finalGpName:  [...input.currentSeasonGps].sort((a, b) => b.round - a.round)[0]?.name ?? null,
        remainingGps: input.currentSeasonGps.filter((gp) => !gp.finalized).length,
      }
    : null

  return {
    closedSeasons,
    honours: buildHonours(closedSeasons),
    records: buildRecords(input, closedSeasons, profileByUser),
    currentSeason,
  }
}

function toSeasonOutcome(season: number, standings: Standing[]): SeasonOutcome {
  const champions = selectChampions(standings)
  const championIds = new Set(champions.map((champion) => champion.user_id))
  const runnerUp = standings.find((standing) => !championIds.has(standing.user_id)) ?? null
  return {
    season,
    standings,
    champions,
    runnerUp,
    margin: champions.length > 0 && runnerUp ? champions[0].total - runnerUp.total : null,
  }
}

function buildHonours(closedSeasons: readonly SeasonOutcome[]): HonourEntry[] {
  const byUser = new Map<string, HonourEntry>()
  for (const outcome of closedSeasons) {
    const championIds = new Set(outcome.champions.map((champion) => champion.user_id))
    // Place sportive : deux 3es ex æquo montent tous les deux sur le podium (#275).
    const positions = sportingPositions(outcome.standings)
    outcome.standings.forEach((standing, index) => {
      const isChampion = championIds.has(standing.user_id)
      // Un podium se gagne : un membre à 0 point n'en compte jamais.
      if (!isChampion && (positions[index] > PODIUM_SIZE || standing.total <= 0)) return
      const entry = byUser.get(standing.user_id)
        ?? { userId: standing.user_id, profile: standing.profile, titles: 0, podiums: 0 }
      entry.titles  += isChampion ? 1 : 0
      entry.podiums += 1
      byUser.set(standing.user_id, entry)
    })
  }
  return [...byUser.values()].sort((a, b) =>
    b.titles - a.titles || b.podiums - a.podiums || a.profile.pseudo.localeCompare(b.profile.pseudo))
}

// ── Records ────────────────────────────────────────────────────────────────
// Tous calculés dans l'ordre chronologique : à égalité, le premier à avoir
// établi le record le garde. Un record à 0 n'est pas affiché.

type Candidate = Omit<LeagueRecord, 'profile'>

function buildRecords(
  input:         PalmaresInput,
  closedSeasons: readonly SeasonOutcome[],
  profileByUser: ReadonlyMap<string, ProfileSummary>,
): LeagueRecord[] {
  const candidates: (Candidate | null)[] = [
    bestGp(input.scores),
    mostExactInSeason(input.scores),
    longestWinStreak(input.scores),
    bestWdcPrediction(input.seasonTotals),
    biggestTitleMargin(closedSeasons),
  ]
  return candidates.flatMap((candidate) => {
    const profile = candidate && profileByUser.get(candidate.userId)
    return candidate && profile && candidate.value > 0 ? [{ ...candidate, profile }] : []
  })
}

/** Garde le meilleur candidat ; à égalité, le premier (ordre chronologique). */
function keepBest(best: Candidate | null, candidate: Candidate): Candidate {
  return best === null || candidate.value > best.value ? candidate : best
}

const chronological = (a: { season: number; round: number }, b: { season: number; round: number }) =>
  a.season - b.season || a.round - b.round

/** Totaux par GP finalisé et par membre, dans l'ordre chronologique des GP. */
function finalizedGpTotals(scores: readonly PalmaresScoreRow[]) {
  const gps = new Map<string, { gp: PalmaresGp; season: number; totals: Map<string, number> }>()
  for (const score of scores) {
    if (!score.gp?.finalized) continue
    const entry = gps.get(score.gp.id) ?? { gp: score.gp, season: score.season, totals: new Map() }
    entry.totals.set(score.user_id, (entry.totals.get(score.user_id) ?? 0) + score.final_score)
    gps.set(score.gp.id, entry)
  }
  return [...gps.values()].sort((a, b) =>
    chronological({ season: a.season, round: a.gp.round }, { season: b.season, round: b.gp.round }))
}

function bestGp(scores: readonly PalmaresScoreRow[]): Candidate | null {
  let best: Candidate | null = null
  for (const { gp, season, totals } of finalizedGpTotals(scores)) {
    for (const [userId, value] of sortedTotals(totals)) {
      best = keepBest(best, { kind: 'bestGp', value, userId, season, gpName: gp.name })
    }
  }
  return best
}

/** Totaux d'un GP triés par membre : départage déterministe d'une égalité sur un même GP. */
function sortedTotals(totals: ReadonlyMap<string, number>): [string, number][] {
  return [...totals].sort(([a], [b]) => a.localeCompare(b))
}

function mostExactInSeason(scores: readonly PalmaresScoreRow[]): Candidate | null {
  const bySeasonUser = new Map<string, { season: number; userId: string; value: number }>()
  for (const score of scores) {
    const key = `${score.season}:${score.user_id}`
    const entry = bySeasonUser.get(key) ?? { season: score.season, userId: score.user_id, value: 0 }
    entry.value += score.exact_positions
    bySeasonUser.set(key, entry)
  }
  let best: Candidate | null = null
  for (const entry of [...bySeasonUser.values()].sort((a, b) => a.season - b.season)) {
    best = keepBest(best, { kind: 'mostExactInSeason', ...entry })
  }
  return best
}

/**
 * Plus longue série de GP gagnés d'affilée, au sein d'une même saison. Vainqueur
 * d'un GP = meilleur total de la ligue sur ce GP ; à égalité, chacun des premiers
 * prolonge sa série.
 */
function longestWinStreak(scores: readonly PalmaresScoreRow[]): Candidate | null {
  let best: Candidate | null = null
  let streaks = new Map<string, { length: number; startGp: string }>()
  let previousSeason: number | null = null

  for (const { gp, season, totals } of finalizedGpTotals(scores)) {
    if (season !== previousSeason) streaks = new Map()
    previousSeason = season

    const top = Math.max(0, ...totals.values())
    const winners = top > 0 ? sortedTotals(totals).filter(([, value]) => value === top).map(([userId]) => userId) : []
    const next = new Map<string, { length: number; startGp: string }>()
    for (const userId of winners) {
      const ongoing = streaks.get(userId)
      const streak = { length: (ongoing?.length ?? 0) + 1, startGp: ongoing?.startGp ?? gp.name }
      next.set(userId, streak)
      if (streak.length >= MIN_WIN_STREAK) {
        best = keepBest(best, {
          kind: 'longestWinStreak', value: streak.length, userId, season,
          gpName: streak.startGp, gpEndName: gp.name,
        })
      }
    }
    streaks = next
  }
  return best
}

function bestWdcPrediction(seasonTotals: readonly PalmaresSeasonTotalRow[]): Candidate | null {
  let best: Candidate | null = null
  for (const row of [...seasonTotals].sort((a, b) => a.season - b.season)) {
    best = keepBest(best, { kind: 'bestWdcPrediction', value: row.wdcTotal, userId: row.user_id, season: row.season })
  }
  return best
}

function biggestTitleMargin(closedSeasons: readonly SeasonOutcome[]): Candidate | null {
  let best: Candidate | null = null
  for (const outcome of [...closedSeasons].sort((a, b) => a.season - b.season)) {
    if (outcome.champions.length !== 1 || outcome.margin === null) continue
    best = keepBest(best, {
      kind: 'biggestTitleMargin', value: outcome.margin, userId: outcome.champions[0].user_id, season: outcome.season,
    })
  }
  return best
}
