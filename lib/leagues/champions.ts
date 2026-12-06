import { t } from '@/lib/i18n'
import { DISPLAY_LOCALE } from '@/lib/dates'
import { compareStandings, type Standing } from './standings'

// Champion(s) de ligue en fin de saison et push d'annonce (#268) — logique pure.

type RankedMember = Pick<Standing, 'user_id' | 'total' | 'exact'>

export interface ChampionPush {
  title: string
  body:  string
  url:   string
}

export interface LeagueSeasonOutcome {
  leagueId:   string
  leagueName: string
  season:     number
  /** Classement final de la ligue (`buildStandings`), points WDC/WCC compris. */
  standings:  readonly Standing[]
}

/**
 * Champion(s) d'un classement : le premier selon `compareStandings` (points, puis
 * positions exactes), et tous ceux à égalité parfaite avec lui (co-champions).
 * Aucun champion si personne n'a marqué : une ligue inactive n'a rien à annoncer.
 */
export function selectChampions<Member extends RankedMember>(standings: readonly Member[]): Member[] {
  const leader = standings.reduce<Member | null>(
    (best, member) => (best === null || compareStandings(member, best) < 0 ? member : best),
    null,
  )
  if (!leader || leader.total <= 0) return []
  return standings.filter((member) => compareStandings(member, leader) === 0)
}

const nameList = new Intl.ListFormat(DISPLAY_LOCALE, { style: 'long', type: 'conjunction' })

/**
 * Push personnalisé pour chaque membre de la ligue : le ou les champions reçoivent
 * leurs félicitations, les autres apprennent qui a gagné et de combien. Map vide
 * s'il n'y a pas de champion.
 */
export function planChampionPushes(outcome: LeagueSeasonOutcome): Map<string, ChampionPush> {
  const champions = selectChampions(outcome.standings)
  if (champions.length === 0) return new Map()

  const { leagueId, leagueName: league, season, standings } = outcome
  const url        = `/leagues/${leagueId}`
  const points     = champions[0].total
  const isShared   = champions.length > 1
  const championIds = new Set(champions.map((champion) => champion.user_id))
  const pseudosExcept = (userId: string | null) =>
    nameList.format(champions.filter((c) => c.user_id !== userId).map((c) => c.profile.pseudo))

  const pushes = new Map<string, ChampionPush>()
  for (const member of standings) {
    if (championIds.has(member.user_id)) {
      pushes.set(member.user_id, isShared
        ? {
            url,
            title: t('championPush.sharedWinnerTitle', { league }),
            body:  t('championPush.sharedWinnerBody', { others: pseudosExcept(member.user_id), points }),
          }
        : {
            url,
            title: t('championPush.soloWinnerTitle', { league }),
            body:  t('championPush.soloWinnerBody', { season, points }),
          })
      continue
    }

    const gap = points - member.total
    pushes.set(member.user_id, {
      url,
      title: isShared
        ? t('championPush.sharedOtherTitle', { champions: pseudosExcept(null), league })
        : t('championPush.soloOtherTitle', { champion: champions[0].profile.pseudo, league }),
      body: gap === 0
        ? t('championPush.otherBodyTieBreak', { season, points })
        : t('championPush.otherBody', { season, points, gap }),
    })
  }
  return pushes
}
