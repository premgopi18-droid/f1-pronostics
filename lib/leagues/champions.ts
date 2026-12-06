import { t } from '@/lib/i18n'
import { compareStandings, type Standing } from './standings'

// Champion(s) de ligue en fin de saison et push d'annonce (#268) — logique pure.

type RankedMember = Pick<Standing, 'user_id' | 'total' | 'exact'>

export interface ChampionPush {
  title: string
  body:  string
  url:   string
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

/** Paramètre d'URL qui signale une arrivée sur le palmarès depuis le push champion (#270). */
export const FROM_PUSH_PARAM = 'from'
export const FROM_PUSH_VALUE = 'push'

/** Page palmarès d'une ligue (#269). */
export function palmaresPath(leagueId: string): string {
  return `/leagues/${leagueId}/palmares`
}

/**
 * Push d'annonce de fin de saison : le même pour tous les membres, sans nommer
 * le champion. Le suspense se lève à l'ouverture du palmarès (décision 06/12/2026).
 */
export function buildChampionPush(league: { id: string; name: string }, season: number): ChampionPush {
  return {
    title: t('championPush.title', { league: league.name, season }),
    body:  t('championPush.body'),
    url:   `${palmaresPath(league.id)}?${FROM_PUSH_PARAM}=${FROM_PUSH_VALUE}`,
  }
}
