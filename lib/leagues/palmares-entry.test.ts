import { describe, it, expect } from 'vitest'
import { summarizePalmaresEntry } from './palmares-entry'

const row = (season: number, userId: string) => ({ season, user_id: userId, pseudo: userId })

describe('summarizePalmaresEntry', () => {
  it('aucune saison terminée → carte vide', () => {
    expect(summarizePalmaresEntry([], 2026)).toEqual({ closedSeasons: 0, latest: null, justEnded: false })
  })

  it('la saison courante vient de se terminer → justEnded, champion et 1er titre', () => {
    expect(summarizePalmaresEntry([row(2026, 'lea')], 2026)).toEqual({
      closedSeasons: 1,
      latest:        { season: 2026, championPseudos: ['lea'], titles: 1 },
      justEnded:     true,
    })
  })

  it('saison suivante en cours → champion en titre de la saison précédente, titres cumulés', () => {
    const summary = summarizePalmaresEntry([row(2026, 'lea'), row(2027, 'me'), row(2028, 'lea')], 2029)
    expect(summary).toEqual({
      closedSeasons: 3,
      latest:        { season: 2028, championPseudos: ['lea'], titles: 2 },
      justEnded:     false,
    })
  })

  it('titre partagé → tous les co-champions, pas de compteur de titres', () => {
    const summary = summarizePalmaresEntry([row(2026, 'lea'), row(2027, 'me'), row(2027, 'karim')], 2027)
    expect(summary.closedSeasons).toBe(2)
    expect(summary.latest).toEqual({ season: 2027, championPseudos: ['karim', 'me'], titles: null })
  })
})
