import { describe, it, expect } from 'vitest'
import { planChampionPushes, selectChampions } from './champions'
import type { Standing } from './standings'

const member = (userId: string, total: number, exact: number, pseudo = userId): Standing => ({
  user_id:  userId,
  is_admin: false,
  profile:  { pseudo, avatarKey: null, avatarUrl: null },
  total,
  exact,
})

const outcome = (standings: Standing[]) => ({
  leagueId:   'league-1',
  leagueName: 'Les Pole Sitters',
  season:     2026,
  standings,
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

describe('planChampionPushes', () => {
  it('champion unique : félicitations pour lui, écart personnalisé pour les autres', () => {
    const pushes = planChampionPushes(outcome([
      member('lea', 612, 41, 'Léa-GP'),
      member('me', 587, 38, 'Prem'),
      member('karim', 533, 33, 'Karim'),
    ]))

    expect(pushes.size).toBe(3)
    expect(pushes.get('lea')).toEqual({
      title: '🏆 Tu remportes Les Pole Sitters !',
      body:  'Saison 2026 bouclée avec 612 pts. Bravo !',
      url:   '/leagues/league-1',
    })
    expect(pushes.get('me')).toEqual({
      title: '🏆 Léa-GP remporte Les Pole Sitters',
      body:  'Saison 2026 bouclée : 612 pts, 25 pts devant toi. Vois le classement final.',
      url:   '/leagues/league-1',
    })
    expect(pushes.get('karim')?.body).toContain('79 pts devant toi')
  })

  it('perdu au départage (mêmes points) : pas de « 0 pts devant toi »', () => {
    const pushes = planChampionPushes(outcome([member('lea', 600, 42, 'Léa-GP'), member('me', 600, 40)]))
    expect(pushes.get('me')?.body).toBe(
      'Saison 2026 bouclée : 600 pts comme toi, mais plus de positions exactes. Vois le classement final.',
    )
  })

  it('co-champions : chacun voit les autres, les battus voient tous les noms', () => {
    const pushes = planChampionPushes(outcome([
      member('lea', 600, 40, 'Léa-GP'),
      member('me', 600, 40, 'Prem'),
      member('karim', 600, 40, 'Karim'),
      member('nina', 500, 30, 'Nina'),
    ]))

    expect(pushes.get('lea')).toEqual({
      title: '🏆 Titre partagé dans Les Pole Sitters !',
      body:  'Égalité parfaite avec Prem et Karim : 600 pts et autant de positions exactes.',
      url:   '/leagues/league-1',
    })
    expect(pushes.get('me')?.body).toContain('avec Léa-GP et Karim')
    expect(pushes.get('nina')?.title).toBe('🏆 Léa-GP, Prem et Karim se partagent Les Pole Sitters')
    expect(pushes.get('nina')?.body).toContain('100 pts devant toi')
  })

  it('aucun champion (ligue sans score) → aucun push', () => {
    expect(planChampionPushes(outcome([member('lea', 0, 0), member('me', 0, 0)])).size).toBe(0)
  })

  it('un push par membre du classement, et seulement eux', () => {
    const pushes = planChampionPushes(outcome([member('lea', 10, 1), member('me', 5, 0), member('idle', 0, 0)]))
    expect([...pushes.keys()].sort()).toEqual(['idle', 'lea', 'me'])
  })
})
