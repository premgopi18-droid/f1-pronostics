import { formatNameList, t } from '@/lib/i18n'
import { FROM_PUSH_VALUE } from './champions'
import type { SeasonOutcome } from './palmares'
import { sportingPositions, type Standing } from './standings'

// Animation « révélation du champion » (#270) — logique pure : quand la jouer,
// quoi y écrire, et son minutage. Le composant client ne fait que l'afficher.

/** Les deux déclencheurs, chacun joué au plus une fois par membre et par saison. */
export const REVEAL_TRIGGERS = ['push', 'palmares'] as const
export type RevealTrigger = (typeof REVEAL_TRIGGERS)[number]

export function isRevealTrigger(value: unknown): value is RevealTrigger {
  return typeof value === 'string' && (REVEAL_TRIGGERS as readonly string[]).includes(value)
}

/** Arrivée par le push (`?from=push`) ou par l'app (tout autre accès au palmarès). */
export function revealTriggerFromParam(from: string | string[] | undefined): RevealTrigger {
  return from === FROM_PUSH_VALUE ? 'push' : 'palmares'
}

/**
 * Saison à célébrer : la dernière saison terminée, tant qu'elle est la saison
 * courante (la fin de saison vient d'avoir lieu). Jamais en cours de saison.
 */
export function celebratedSeason(latestClosedSeason: number | null, currentSeason: number): number | null {
  return latestClosedSeason !== null && latestClosedSeason === currentSeason ? latestClosedSeason : null
}

/**
 * Le spectateur peut-il voir l'animation de cette saison ? Même règle pour la page
 * palmarès, la pastille « Nouveau » de la carte et la Server Action :
 * - la saison vient de se terminer (sinon `season` est null) ;
 * - ses champions sont enregistrés : la clôture les écrit juste avant le push, donc
 *   rien n'est révélé avant l'annonce (#268) ;
 * - le spectateur l'a jouée : il a des points de fin de saison, écrits pour chaque
 *   membre au moment de la clôture. Un joueur arrivé après n'a rien à découvrir.
 */
export function isRevealEligible(input: {
  season:             number | null
  championsRecorded:  boolean
  viewerHasSeasonTotal: boolean
}): boolean {
  return input.season !== null && input.championsRecorded && input.viewerHasSeasonTotal
}

/** L'animation s'ouvre d'elle-même si le spectateur y a droit et que ce déclencheur n'a pas encore servi. */
export function shouldAutoPlayReveal(
  eligible:     boolean,
  trigger:      RevealTrigger,
  seenTriggers: ReadonlySet<RevealTrigger>,
): boolean {
  return eligible && !seenTriggers.has(trigger)
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Validation des entrées de la Server Action (endpoint public : rien n'est supposé). */
export function isValidRevealRequest(leagueId: unknown, season: unknown, trigger: unknown): boolean {
  return typeof leagueId === 'string' && UUID_PATTERN.test(leagueId)
    && Number.isInteger(season)
    && isRevealTrigger(trigger)
}

// ── Minutage ───────────────────────────────────────────────────────────────

/** Séquence du départ F1 : 5 feux s'allument un à un, s'éteignent, puis la révélation. */
export const REVEAL_TIMELINE = {
  lampCount:      5,
  firstLampMs:    400,
  lampIntervalMs: 500,
  lightsOutMs:    3200,
  revealMs:       3650,
  countUpMs:      900,
} as const

/** Instant d'allumage de chaque feu (ms depuis le début). */
export function lampOnDelays(): number[] {
  const { lampCount, firstLampMs, lampIntervalMs } = REVEAL_TIMELINE
  return Array.from({ length: lampCount }, (_, index) => firstLampMs + index * lampIntervalMs)
}

/** Compteur de points : décélération (ease-out cubique), entier, borné à la cible. */
export function countUpValue(target: number, elapsedMs: number): number {
  const progress = Math.min(1, Math.max(0, elapsedMs / REVEAL_TIMELINE.countUpMs))
  return Math.round(target * (1 - (1 - progress) ** 3))
}

// ── Textes ─────────────────────────────────────────────────────────────────

export interface RevealCopy {
  kicker:   string
  heading:  string
  subtitle: string
  points:   number
  /** Les deux premiers non-champions, affichés sous le champion. */
  chasers:  { standing: Standing; position: number }[]
}

/** Non-champions affichés sous le champion. */
export const REVEAL_CHASER_COUNT = 2

export function buildRevealCopy(
  outcome:    SeasonOutcome,
  viewerId:   string,
  context:    { leagueName: string; titles: number | null },
): RevealCopy {
  const { season, champions, standings, runnerUp, margin } = outcome
  const isShared = champions.length > 1
  const points = champions[0].total
  // Places sportives : deux joueurs à égalité parfaite partagent la même place (#275).
  const positions = sportingPositions(standings)
  const viewerIndex = standings.findIndex((standing) => standing.user_id === viewerId)
  const isViewerChampion = champions.some((champion) => champion.user_id === viewerId)

  const titleSuffix = context.titles !== null && context.titles > 1
    ? t('championReveal.nthTitle', { count: context.titles })
    : ''
  const kicker = (isShared
    ? t('championReveal.kickerShared', { season, league: context.leagueName })
    : t('championReveal.kicker', { season, league: context.leagueName })) + titleSuffix

  const heading = isViewerChampion && !isShared
    ? t('championReveal.headingYou')
    : formatNameList(champions.map((champion) => champion.profile.pseudo))

  let subtitle: string
  if (isViewerChampion && isShared) {
    subtitle = t('championReveal.subCoChampion')
  } else if (isViewerChampion) {
    if (!runnerUp || margin === null) subtitle = t('championReveal.subChampionAlone', { points })
    else if (margin === 0) subtitle = t('championReveal.subChampionTieBreak', { points, pseudo: runnerUp.profile.pseudo })
    else subtitle = t('championReveal.subChampion', { points, margin, pseudo: runnerUp.profile.pseudo })
  } else if (viewerIndex >= 0) {
    const gap = points - standings[viewerIndex].total
    const rank = positions[viewerIndex]
    subtitle = gap === 0
      ? t('championReveal.subOtherTieBreak', { rank })
      : t('championReveal.subOther', { rank, gap })
  } else {
    subtitle = t('championReveal.subSpectator', { points })
  }

  const championIds = new Set(champions.map((champion) => champion.user_id))
  const chasers = standings
    .map((standing, index) => ({ standing, position: positions[index] }))
    .filter(({ standing }) => !championIds.has(standing.user_id))
    .slice(0, REVEAL_CHASER_COUNT)

  return { kicker, heading, subtitle, points, chasers }
}
