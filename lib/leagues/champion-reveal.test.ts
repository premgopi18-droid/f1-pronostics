import { describe, it, expect } from 'vitest'
import {
  REVEAL_TIMELINE,
  buildRevealCopy,
  celebratedSeason,
  countUpValue,
  isRevealEligible,
  isRevealTrigger,
  isValidRevealRequest,
  lampOnDelays,
  revealTriggerFromParam,
  shouldAutoPlayReveal,
} from './champion-reveal'
import type { SeasonOutcome } from './palmares'
import type { Standing } from './standings'

const standing = (userId: string, total: number, exact = 0): Standing => ({
  user_id:  userId,
  is_admin: false,
  profile:  { pseudo: userId === 'lea' ? 'Léa-GP' : userId, avatarKey: null, avatarUrl: null },
  total,
  exact,
})

const outcome = (standings: Standing[], championCount = 1): SeasonOutcome => {
  const champions = standings.slice(0, championCount)
  const runnerUp = standings[championCount] ?? null
  return {
    season: 2026,
    standings,
    champions,
    runnerUp,
    margin: runnerUp ? champions[0].total - runnerUp.total : null,
  }
}

const context = { leagueName: 'Les Pole Sitters', titles: 1 }

describe('déclenchement', () => {
  it('push uniquement avec ?from=push, sinon entrée par l’app', () => {
    expect(revealTriggerFromParam('push')).toBe('push')
    expect(revealTriggerFromParam(undefined)).toBe('palmares')
    expect(revealTriggerFromParam('autre')).toBe('palmares')
    expect(revealTriggerFromParam(['push', 'push'])).toBe('palmares')
  })

  it('isRevealTrigger : garde d’entrée de la Server Action', () => {
    expect(isRevealTrigger('push')).toBe(true)
    expect(isRevealTrigger('palmares')).toBe(true)
    expect(isRevealTrigger('admin')).toBe(false)
    expect(isRevealTrigger(42)).toBe(false)
  })

  it('saison célébrée = dernière saison terminée, seulement si c’est la saison courante', () => {
    expect(celebratedSeason(2026, 2026)).toBe(2026)
    expect(celebratedSeason(2026, 2027)).toBeNull() // saison 2027 en cours : jamais d'animation
    expect(celebratedSeason(null, 2026)).toBeNull()
  })

  it('chaque déclencheur une fois : l’autre reste disponible (2 fois max)', () => {
    expect(shouldAutoPlayReveal(true, 'push', new Set())).toBe(true)
    expect(shouldAutoPlayReveal(true, 'push', new Set(['push']))).toBe(false)
    expect(shouldAutoPlayReveal(true, 'palmares', new Set(['push']))).toBe(true)
    expect(shouldAutoPlayReveal(true, 'palmares', new Set(['push', 'palmares']))).toBe(false)
    expect(shouldAutoPlayReveal(false, 'palmares', new Set())).toBe(false)
  })
})

describe('isRevealEligible — règle commune page / carte / Server Action', () => {
  const eligible = { season: 2026, championsRecorded: true, viewerHasSeasonTotal: true }

  it('saison qui vient de se terminer, champions enregistrés, spectateur l’ayant jouée → oui', () => {
    expect(isRevealEligible(eligible)).toBe(true)
  })

  it('en cours de saison (pas de saison célébrée) → non', () => {
    expect(isRevealEligible({ ...eligible, season: null })).toBe(false)
  })

  it('champions pas encore enregistrés (clôture en cours, push pas encore parti) → non, pas de divulgâchage', () => {
    expect(isRevealEligible({ ...eligible, championsRecorded: false })).toBe(false)
  })

  it('arrivé après la clôture (aucun point de fin de saison) → non, rien à découvrir', () => {
    expect(isRevealEligible({ ...eligible, viewerHasSeasonTotal: false })).toBe(false)
  })
})

describe('isValidRevealRequest — entrées de la Server Action', () => {
  const leagueId = '0f8fad5b-d9cb-469f-a165-70867728950e'

  it('accepte une requête bien formée', () => {
    expect(isValidRevealRequest(leagueId, 2026, 'push')).toBe(true)
    expect(isValidRevealRequest(leagueId, 2026, 'palmares')).toBe(true)
  })

  it('rejette un identifiant de ligue malformé, une saison non entière, un déclencheur inconnu', () => {
    expect(isValidRevealRequest('league-1', 2026, 'push')).toBe(false)
    expect(isValidRevealRequest(`${leagueId}' or 1=1`, 2026, 'push')).toBe(false)
    expect(isValidRevealRequest(leagueId, 2026.5, 'push')).toBe(false)
    expect(isValidRevealRequest(leagueId, '2026', 'push')).toBe(false)
    expect(isValidRevealRequest(leagueId, 2026, 'admin')).toBe(false)
    expect(isValidRevealRequest(42, 2026, 'push')).toBe(false)
  })
})

describe('minutage', () => {
  it('5 feux espacés, tous allumés avant l’extinction, révélation juste après', () => {
    const delays = lampOnDelays()
    expect(delays).toHaveLength(REVEAL_TIMELINE.lampCount)
    expect(delays[1] - delays[0]).toBe(REVEAL_TIMELINE.lampIntervalMs)
    expect(delays.at(-1)!).toBeLessThan(REVEAL_TIMELINE.lightsOutMs)
    expect(REVEAL_TIMELINE.lightsOutMs).toBeLessThan(REVEAL_TIMELINE.revealMs)
  })

  it('compteur : part de 0, finit exactement sur la cible, jamais au-delà', () => {
    expect(countUpValue(612, 0)).toBe(0)
    expect(countUpValue(612, REVEAL_TIMELINE.countUpMs / 2)).toBeGreaterThan(306) // ease-out : déjà plus de la moitié
    expect(countUpValue(612, REVEAL_TIMELINE.countUpMs)).toBe(612)
    expect(countUpValue(612, REVEAL_TIMELINE.countUpMs * 3)).toBe(612)
    expect(countUpValue(612, -50)).toBe(0)
  })
})

describe('buildRevealCopy', () => {
  const final = [standing('lea', 612), standing('me', 587), standing('romain', 561), standing('karim', 533)]

  it('un autre gagne : nom du champion, ta place et ton écart, les deux suivants', () => {
    const copy = buildRevealCopy(outcome(final), 'me', context)
    expect(copy.kicker).toBe('Champion 2026 · Les Pole Sitters')
    expect(copy.heading).toBe('Léa-GP')
    expect(copy.subtitle).toBe('Tu finis 2e, à 25 pts. La revanche commence la saison prochaine.')
    expect(copy.points).toBe(612)
    expect(copy.chasers.map(({ standing: s, position }) => [s.user_id, position])).toEqual([['me', 2], ['romain', 3]])
  })

  it('tu es champion : « C’est toi ! » et ton avance', () => {
    const copy = buildRevealCopy(outcome(final), 'lea', context)
    expect(copy.heading).toBe('C\'est toi !')
    expect(copy.subtitle).toBe('612 pts, 25 de plus que me. Le titre est à toi.')
  })

  it('titre gagné au départage : pas de « 0 de plus »', () => {
    const copy = buildRevealCopy(outcome([standing('lea', 600, 40), standing('me', 600, 38)]), 'lea', context)
    expect(copy.subtitle).toBe('600 pts, à égalité avec me : le titre s\'est joué aux positions exactes.')
    expect(buildRevealCopy(outcome([standing('lea', 600, 40), standing('me', 600, 38)]), 'me', context).subtitle)
      .toBe('Tu finis 2e, à égalité de points : départagés aux positions exactes.')
  })

  it('co-champions : tous les noms, message partagé, poursuivants après eux', () => {
    const shared = outcome([standing('lea', 600, 40), standing('karim', 600, 40), standing('me', 580)], 2)
    const copy = buildRevealCopy(shared, 'karim', context)
    expect(copy.kicker).toBe('Titre partagé 2026 · Les Pole Sitters')
    expect(copy.heading).toBe('Léa-GP et karim')
    expect(copy.subtitle).toBe('Titre partagé : mêmes points, autant de positions exactes.')
    expect(copy.chasers.map(({ position }) => position)).toEqual([3])
  })

  it('n-ième titre dans le sur-titre, pas pour un premier titre', () => {
    expect(buildRevealCopy(outcome(final), 'me', { ...context, titles: 2 }).kicker)
      .toBe('Champion 2026 · Les Pole Sitters · 2e titre')
  })

  it('spectateur absent du classement final (arrivé après) : simple rappel des points', () => {
    expect(buildRevealCopy(outcome(final), 'newcomer', context).subtitle).toBe('612 pts au classement final.')
  })

  it('champion seul membre classé : pas de dauphin', () => {
    expect(buildRevealCopy(outcome([standing('lea', 100)]), 'lea', context).subtitle).toBe('100 pts. Le titre est à toi.')
  })
})

describe('buildRevealCopy — égalités parfaites (#275)', () => {
  it('deux 2es ex æquo : même place pour les deux, dans le texte comme dans les poursuivants', () => {
    const tied = outcome([standing('lea', 612, 41), standing('me', 587, 38), standing('romain', 587, 38), standing('karim', 533)])
    const copy = buildRevealCopy(tied, 'romain', context)
    expect(copy.subtitle).toBe('Tu finis 2e, à 25 pts. La revanche commence la saison prochaine.')
    expect(copy.chasers.map(({ position }) => position)).toEqual([2, 2])
  })
})
