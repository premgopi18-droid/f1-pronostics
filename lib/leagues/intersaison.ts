import type { ProfileSummary } from './standings'

// Intersaison (#272) — règles pures entre la clôture de la saison N et la bascule
// en N+1 (1er janvier). Aucun I/O : les pages et lib/data fournissent les lignes.

/** Où en est la saison courante de l'app. */
export interface SeasonPhase {
  currentSeason: number
  /** La saison courante est clôturée : on est en intersaison (décembre). */
  currentClosed: boolean
}

/**
 * Saison d'inscription d'un joueur qui rejoint (ou d'une ligue créée) maintenant :
 * après la clôture de N, toujours N+1. Il n'apparaît jamais dans la saison terminée.
 */
export function joinTargetSeason(phase: SeasonPhase): number {
  return phase.currentClosed ? phase.currentSeason + 1 : phase.currentSeason
}

/** Saisons dont les adhésions comptent pour l'utilisateur maintenant (listes de ligues). */
export function visibleMembershipSeasons(phase: SeasonPhase): number[] {
  return phase.currentClosed ? [phase.currentSeason, phase.currentSeason + 1] : [phase.currentSeason]
}

export type LeagueSeasonView =
  /** Membre de la saison courante : la page ligue habituelle. */
  | { kind: 'current'; season: number }
  /** Inscrit seulement pour N+1 pendant l'intersaison : ligue « en préparation ». */
  | { kind: 'preparing'; season: number; previousSeason: number }

/** Quelle saison montrer à ce membre sur la page ligue, ou null s'il n'y est pas inscrit. */
export function leagueSeasonForViewer(
  memberSeasons: ReadonlySet<number>,
  phase:         SeasonPhase,
): LeagueSeasonView | null {
  if (memberSeasons.has(phase.currentSeason)) return { kind: 'current', season: phase.currentSeason }
  const next = joinTargetSeason(phase)
  if (phase.currentClosed && memberSeasons.has(next)) {
    return { kind: 'preparing', season: next, previousSeason: phase.currentSeason }
  }
  return null
}

/**
 * Adhésions à afficher dans les listes de ligues : une par ligue, celle de la saison
 * courante en priorité, sinon (intersaison) celle de la saison suivante, marquée
 * `preparing`. L'ordre d'entrée est conservé (tri par date d'adhésion en amont).
 */
export function pickVisibleMemberships<Row extends { league_id: string; season: number }>(
  rows:  readonly Row[],
  phase: SeasonPhase,
): (Row & { preparing: boolean })[] {
  const picked = new Map<string, Row & { preparing: boolean }>()
  for (const row of rows) {
    const view = leagueSeasonForViewer(new Set([row.season]), phase)
    if (!view) continue
    const candidate = { ...row, preparing: view.kind === 'preparing' }
    const existing = picked.get(row.league_id)
    if (!existing || (existing.preparing && !candidate.preparing)) picked.set(row.league_id, candidate)
  }
  return [...picked.values()]
}

/**
 * Inscrits pour la saison suivante pendant l'intersaison : les membres de la saison
 * terminée (reconduits au 1er janvier) puis les nouveaux venus déjà inscrits, chacun
 * une fois, les nouveaux marqués `isNew`.
 */
export function buildNextSeasonHolders<Member extends { user_id: string; profile: ProfileSummary }>(
  currentMembers: readonly Member[],
  nextMembers:    readonly Member[],
): { userId: string; profile: ProfileSummary; isNew: boolean }[] {
  const currentIds = new Set(currentMembers.map((member) => member.user_id))
  const holders = currentMembers.map((member) => ({ userId: member.user_id, profile: member.profile, isNew: false }))
  for (const member of nextMembers) {
    if (currentIds.has(member.user_id)) continue
    holders.push({ userId: member.user_id, profile: member.profile, isNew: true })
    currentIds.add(member.user_id)
  }
  return holders
}

/**
 * Ce qui empêche ce joueur de rejoindre maintenant, ou null s'il peut. `holderIds` :
 * les joueurs qui occupent une place pour la saison cible (membres de la saison
 * courante, et en intersaison aussi les inscrits de la suivante).
 */
export function joinBlocker(
  holderIds:  readonly string[],
  userId:     string,
  maxMembers: number,
): 'already_member' | 'full' | null {
  if (holderIds.includes(userId)) return 'already_member'
  if (seatsTaken(holderIds) >= maxMembers) return 'full'
  return null
}

/**
 * Places occupées pour la saison cible. En intersaison, les membres de N seront
 * reconduits au 1er janvier : ils comptent déjà, en plus des nouveaux venus inscrits
 * en N+1 (chaque joueur une seule fois). La reconduction ne peut ainsi jamais
 * dépasser le plafond de la ligue.
 */
export function seatsTaken(memberUserIds: readonly string[]): number {
  return new Set(memberUserIds).size
}
