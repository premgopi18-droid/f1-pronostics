import { describe, it, expect } from 'vitest'
import { buildChampionPush, selectChampions } from './champions'
import type { Standing } from './standings'

const member = (userId: string, total: number, exact: number): Standing => ({
  user_id:  userId,
  is_admin: false,
  profile:  { pseudo: userId, avatarKey: null, avatarUrl: null },
  total,
  exact,
})

describe('selectChampions', () => {
  it('plus de points → seul champion', () => {
    const champions = selectChampions([member('lea', 612, 41), member('me', 587, 45)])
    expect(champions.map((c) => c.user_id)).toEqual(['lea'])
  })

  it('égalité de points → départage aux positions exactes', () => {
    const champions = selectChampions([member('lea', 600, 40), member('me', 600, 42)])
    expect(champions.map((c) => c.user_id)).toEqual(['me'])
  })

  it('égalité parfaite (points et positions exactes) → co-champions', () => {
    const champions = selectChampions([member('lea', 600, 40), member('me', 600, 40), member('karim', 599, 50)])
    expect(champions.map((c) => c.user_id)).toEqual(['lea', 'me'])
  })

  it('ne dépend pas de l’ordre d’entrée', () => {
    const champions = selectChampions([member('karim', 10, 1), member('lea', 612, 41), member('me', 587, 38)])
    expect(champions.map((c) => c.user_id)).toEqual(['lea'])
  })

  it('personne n’a marqué → aucun champion', () => {
    expect(selectChampions([member('lea', 0, 0), member('me', 0, 0)])).toEqual([])
  })

  it('classement vide → aucun champion', () => {
    expect(selectChampions([])).toEqual([])
  })
})

describe('buildChampionPush', () => {
  const push = buildChampionPush({ id: 'league-1', name: 'Les Pole Sitters' }, 2026)

  it('annonce la fin de saison de la ligue et ouvre son palmarès (depuis le push)', () => {
    expect(push).toEqual({
      title: '🏁 Les Pole Sitters : la saison 2026 est bouclée !',
      body:  'Le champion est connu. Ouvre vite pour découvrir qui l\'emporte 🏆',
      url:   '/leagues/league-1/palmares?from=push',
    })
  })

  it('suspense : ne nomme jamais le champion', () => {
    expect(push.title + push.body).not.toMatch(/remporte|partagent|Tu /)
  })
})
