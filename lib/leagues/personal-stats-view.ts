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

export interface RivalView {
  profile: ProfileSummary
  points:  string
  detail:  string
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
    enemy:       stats.enemy && rivalView(stats.enemy, lookups),
    adversary:   stats.adversary && rivalView(stats.adversary, lookups),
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

function rivalView(rival: Rival, lookups: PersonalStatsLookups): RivalView {
  const attacks = rival.attacks === 1
    ? t('palmares.myStats.attacksOne')
    : t('palmares.myStats.attacksMany', { count: rival.attacks })
  const byItem = rival.byItem.map(({ itemType, count }) => {
    const key = RIVAL_ITEM_KEYS[itemType as keyof typeof RIVAL_ITEM_KEYS]
    const item = key ? t(key) : itemType
    return count > 1 ? t('palmares.myStats.itemCount', { item, count }) : item
  })
  return {
    profile: lookups.profile(rival.userId),
    points:  integerFormat.format(rival.points),
    detail:  [attacks, byItem.join(', ')].join(' · '),
  }
}

function picksLabel(count: number): string {
  return count === 1 ? t('palmares.myStats.picksOne') : t('palmares.myStats.picksMany', { count: integerFormat.format(count) })
}

function periodNote(period: StatsPeriod): string {
  return period === 'all' ? t('palmares.myStats.noteAll') : t('palmares.myStats.noteSeason', { season: period })
}
