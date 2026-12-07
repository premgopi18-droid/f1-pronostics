import { t } from '@/lib/i18n'
import { DISPLAY_LOCALE } from '@/lib/dates'
import { SESSION_SHORT_LABEL_KEY } from '@/lib/i18n/session-labels'
import type { ProfileSummary } from '@/lib/leagues/standings'
import {
  buildPersonalStats,
  statsPeriods,
  type Contribution,
  type ExactPositions,
  type PersonalStats,
  type PersonalStatsInput,
  type Rival,
  type StatsPeriod,
} from './personal-stats'

// « Mes stats » (#280) : mise en forme des stats pour l'affichage. Tout est calculé
// côté serveur pour chaque période ; le composant client ne fait que basculer.

/** Noms, couleurs et profils nécessaires à l'affichage. */
export interface PersonalStatsLookups {
  driverName:  (code: string) => string
  /** Couleur de l'écurie du pilote : celle de la saison affichée (`null` = toutes saisons → la plus récente). */
  driverColor: (code: string, season: number | null) => string
  teamName:    (code: string) => string
  teamColor:   (code: string) => string
  profile:     (userId: string) => ProfileSummary
}

export interface StatCardView {
  name:   string
  color:  string
  value:  string
  unit:   string
  detail: string | null
}

/**
 * Les 4 cartes de rivalité (#287). Coût réel : pire ennemi (reçu) et meilleur
 * adversaire (infligé). Total tenté, boucliers compris : traître (reçu) et proie
 * (infligé), les cartes « sournoises ».
 */
export type RivalKind = 'enemy' | 'adversary' | 'traitor' | 'prey'

export interface RivalView {
  profile: ProfileSummary
  /** Libellé du gros chiffre (« t'a coûté », « a tenté de te prendre »…). */
  caption: string
  /** Gros chiffre : coût réel (ennemi, adversaire) ou total tenté (traître, proie). */
  points:  string
  unit:    string
  /** Cartes de coût dont un bouclier a annulé des points : le total tenté, mis en avant (et en toutes lettres). */
  attempt: { label: string; points: string; srPoints: string } | null
  /** Ce qu'ont fait les boucliers (« 25 évités grâce à ton bouclier »), s'ils ont annulé des points. */
  shield:  string | null
  /** Attaques de la rivalité, annulées comprises. */
  attacks: string
  /** Libellé et chiffre en toutes lettres, pour les lecteurs d'écran (lu après le pseudo). */
  srLabel: string
}

export interface ExactPositionsView {
  count:  string
  detail: string
}

export interface PersonalStatsView {
  exactPositions: ExactPositionsView | null
  bestGp:     { title: string; points: string; detail: string } | null
  bestDriver:  StatCardView | null
  bestTeam:    StatCardView | null
  worstDriver: StatCardView | null
  worstTeam:   StatCardView | null
  enemy:       RivalView | null
  adversary:   RivalView | null
  traitor:     RivalView | null
  prey:        RivalView | null
  /** Au moins une attaque reçue / lancée, même sans coût : choisit le message des cartes de coût vides. */
  attackedBy:     boolean
  attackedOthers: boolean
}

/** Les cartes de stats ; aucune remplie → message « tes stats apparaîtront… ». */
const STAT_CARDS = [
  'exactPositions', 'bestGp', 'bestDriver', 'bestTeam', 'worstDriver', 'worstTeam', 'enemy', 'adversary', 'traitor', 'prey',
] as const satisfies readonly (keyof PersonalStatsView)[]

export function hasPersonalStats(view: PersonalStatsView): boolean {
  return STAT_CARDS.some((card) => view[card] !== null)
}

export interface PersonalStatsPeriodView {
  /** Clé stable de la période (`all` ou l'année). */
  key:   string
  label: string
  note:  string
  view:  PersonalStatsView
}

/** Items affichés dans le détail des rivalités (libellé court). */
const RIVAL_ITEM_KEYS = {
  wild_card:    'palmares.myStats.items.wild_card',
  block_driver: 'palmares.myStats.items.block_driver',
} as const

const integerFormat = new Intl.NumberFormat(DISPLAY_LOCALE, { maximumFractionDigits: 0 })
const ratioFormat = new Intl.NumberFormat(DISPLAY_LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const percentFormat = new Intl.NumberFormat(DISPLAY_LOCALE, { style: 'percent', maximumFractionDigits: 0 })
const signedFormat = new Intl.NumberFormat(DISPLAY_LOCALE, { maximumFractionDigits: 0, signDisplay: 'exceptZero' })

/** Taux affiché à l'entier : on ne descend pas sous 1 % s'il y a au moins une exacte… */
const MIN_NONZERO_RATE = 0.01
/** … ni ne monte à 100 % tant que tout n'est pas exact. */
const MAX_INCOMPLETE_RATE = 0.99

/** Taux de positions exactes, borné pour que l'arrondi ne contredise jamais le nombre. */
function displayedRate({ count, predicted }: ExactPositions): number {
  const rate = count / predicted
  if (count > 0 && rate < MIN_NONZERO_RATE) return MIN_NONZERO_RATE
  if (count < predicted && rate > MAX_INCOMPLETE_RATE) return MAX_INCOMPLETE_RATE
  return rate
}

/** Une vue par période : toutes saisons d'abord, puis chaque saison jouée. */
export function buildPersonalStatsPeriods(
  input:   PersonalStatsInput,
  lookups: PersonalStatsLookups,
): PersonalStatsPeriodView[] {
  return statsPeriods(input.sessions).map((period) => ({
    key:   String(period),
    label: period === 'all' ? t('palmares.myStats.periodAll') : String(period),
    note:  periodNote(period),
    view:  formatPersonalStats(buildPersonalStats(input, period), lookups, period),
  }))
}

export function formatPersonalStats(
  stats:   PersonalStats,
  lookups: PersonalStatsLookups,
  period:  StatsPeriod,
): PersonalStatsView {
  const season = period === 'all' ? null : period
  const driverColor = (code: string) => lookups.driverColor(code, season)
  return {
    exactPositions: stats.exactPositions && {
      count:  integerFormat.format(stats.exactPositions.count),
      detail: t('palmares.myStats.exactRate', {
        rate:      percentFormat.format(displayedRate(stats.exactPositions)),
        predicted: integerFormat.format(stats.exactPositions.predicted),
      }),
    },
    bestGp: stats.bestGp && {
      title:  t('palmares.myStats.bestGpTitle', { gp: stats.bestGp.gpName, season: stats.bestGp.season }),
      points: integerFormat.format(stats.bestGp.points),
      detail: [
        ...stats.bestGp.bySession.map((session) =>
          t('palmares.myStats.sessionPoints', { session: t(SESSION_SHORT_LABEL_KEY[session.type]), points: integerFormat.format(session.points) })),
        ...(stats.bestGp.itemPoints !== 0
          ? [t('palmares.myStats.gpItems', { points: signedFormat.format(stats.bestGp.itemPoints) })]
          : []),
      ].join(' · '),
    },
    bestDriver:  stats.bestDriver && totalCard(stats.bestDriver, lookups.driverName, driverColor),
    bestTeam:    stats.bestTeam && totalCard(stats.bestTeam, lookups.teamName, lookups.teamColor),
    worstDriver: stats.worstDriver && ratioCard(stats.worstDriver, lookups.driverName, driverColor),
    worstTeam:   stats.worstTeam && ratioCard(stats.worstTeam, lookups.teamName, lookups.teamColor),
    enemy:       stats.enemy && rivalView(stats.enemy, 'enemy', lookups),
    adversary:   stats.adversary && rivalView(stats.adversary, 'adversary', lookups),
    traitor:     stats.traitor && rivalView(stats.traitor, 'traitor', lookups),
    prey:        stats.prey && rivalView(stats.prey, 'prey', lookups),
    attackedBy:     stats.attackedBy,
    attackedOthers: stats.attackedOthers,
  }
}

/** Ce qu'un choix a rapporté au total : « 44 pronos · dont 21 de meilleur tour, 8 d'items ». */
function totalCard(entry: Contribution, name: (code: string) => string, color: (code: string) => string): StatCardView {
  const included = [
    ...(entry.fastestLapPoints > 0 ? [t('palmares.myStats.fastestLapPart', { points: integerFormat.format(entry.fastestLapPoints) })] : []),
    ...(entry.itemPoints > 0 ? [t('palmares.myStats.itemsPart', { points: integerFormat.format(entry.itemPoints) })] : []),
  ]
  const parts = [
    ...(entry.picks > 0 ? [picksLabel(entry.picks)] : []),
    ...(included.length > 0 ? [t('palmares.myStats.included', { parts: included.join(', ') })] : []),
    ...(entry.blockedPoints > 0 ? [t('palmares.myStats.blockedPart', { points: integerFormat.format(entry.blockedPoints) })] : []),
  ]
  return {
    name:   name(entry.code),
    color:  color(entry.code),
    value:  integerFormat.format(entry.points),
    unit:   t('palmares.pointsUnit'),
    detail: parts.length > 0 ? parts.join(' · ') : null,
  }
}

/** Rentabilité d'un choix : points par prono, sur le nombre de pronos. */
function ratioCard(entry: Contribution, name: (code: string) => string, color: (code: string) => string): StatCardView {
  return {
    name:   name(entry.code),
    color:  color(entry.code),
    value:  ratioFormat.format(entry.points / entry.picks),
    unit:   t('palmares.myStats.perPickUnit'),
    detail: picksLabel(entry.picks),
  }
}

/** Sens de la rivalité : attaques reçues (ton bouclier les évite) ou lancées (son bouclier te les fait perdre). */
const RIVAL_DIRECTION = {
  received: {
    attempt:    'palmares.myStats.rivals.attemptReceived',
    shieldAll:  'palmares.myStats.rivals.avoidedAll',
    shieldOne:  'palmares.myStats.rivals.avoidedOne',
    shieldMany: 'palmares.myStats.rivals.avoidedMany',
  },
  dealt: {
    attempt:    'palmares.myStats.rivals.attemptDealt',
    shieldAll:  'palmares.myStats.rivals.lostAll',
    shieldOne:  'palmares.myStats.rivals.lostOne',
    shieldMany: 'palmares.myStats.rivals.lostMany',
  },
} as const

/** Chaque carte : son sens, son gros chiffre (coût réel ou total tenté) et son libellé. */
const RIVAL_CARDS = {
  enemy:     { direction: 'received', measure: 'cost',      caption: 'palmares.myStats.rivals.costReceived' },
  adversary: { direction: 'dealt',    measure: 'cost',      caption: 'palmares.myStats.rivals.costDealt' },
  traitor:   { direction: 'received', measure: 'attempted', caption: 'palmares.myStats.rivals.attemptReceived' },
  prey:      { direction: 'dealt',    measure: 'attempted', caption: 'palmares.myStats.rivals.attemptDealt' },
} as const satisfies Record<RivalKind, { direction: keyof typeof RIVAL_DIRECTION; measure: 'cost' | 'attempted'; caption: string }>

export function rivalView(rival: Rival, kind: RivalKind, lookups: PersonalStatsLookups): RivalView {
  const card = RIVAL_CARDS[kind]
  const direction = RIVAL_DIRECTION[card.direction]
  const caption = t(card.caption)
  const points = rival[card.measure]
  const shield = rival.cancelled === 0
    ? null
    : rival.cancelled === rival.attempted
      ? t(direction.shieldAll)
      : rival.cancelled === 1
        ? t(direction.shieldOne)
        : t(direction.shieldMany, { count: integerFormat.format(rival.cancelled) })
  return {
    profile: lookups.profile(rival.userId),
    caption,
    points:  integerFormat.format(points),
    unit:    pointsUnit(points),
    // Le total tenté n'est rappelé que sur les cartes de coût : c'est déjà le gros chiffre des cartes sournoises.
    attempt: card.measure === 'cost' && shield
      ? {
          label:    t(direction.attempt),
          points:   `${integerFormat.format(rival.attempted)} ${pointsUnit(rival.attempted)}`,
          srPoints: pointsWords(rival.attempted),
        }
      : null,
    shield,
    attacks: attacksLabel(rival),
    srLabel: t('palmares.myStats.rivals.srAmount', { caption, points: pointsWords(points) }),
  }
}

/** « 4 attaques · Wild Card, Bloquer ×3 » (×n seulement au-delà d'une). */
function attacksLabel(rival: Rival): string {
  const attacks = rival.attacks === 1
    ? t('palmares.myStats.attacksOne')
    : t('palmares.myStats.attacksMany', { count: rival.attacks })
  const byItem = rival.byItem.map(({ itemType, count }) => {
    const key = RIVAL_ITEM_KEYS[itemType as keyof typeof RIVAL_ITEM_KEYS]
    const item = key ? t(key) : itemType
    return count > 1 ? t('palmares.myStats.itemCount', { item, count }) : item
  })
  return [attacks, byItem.join(', ')].join(' · ')
}

/** « pt » jusqu'à 1, « pts » au-delà (0 pt, 1 pt, 14 pts). */
function pointsUnit(points: number): string {
  return points <= 1 ? t('palmares.myStats.rivals.pointUnit') : t('palmares.pointsUnit')
}

/** Points en toutes lettres, pour les lecteurs d'écran. */
function pointsWords(points: number): string {
  const count = integerFormat.format(points)
  return points <= 1 ? t('palmares.myStats.rivals.pointWordOne', { count }) : t('palmares.myStats.rivals.pointWordMany', { count })
}

function picksLabel(count: number): string {
  return count === 1 ? t('palmares.myStats.picksOne') : t('palmares.myStats.picksMany', { count: integerFormat.format(count) })
}

function periodNote(period: StatsPeriod): string {
  return period === 'all' ? t('palmares.myStats.noteAll') : t('palmares.myStats.noteSeason', { season: period })
}
