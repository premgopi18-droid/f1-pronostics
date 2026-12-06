import { describe, it, expect } from 'vitest'
import { sportingPositions } from './standings'

const row = (total: number, exact: number) => ({ total, exact })

describe('sportingPositions', () => {
  it('sans égalité : 1, 2, 3, 4', () => {
    expect(sportingPositions([row(831, 93), row(813, 90), row(806, 85), row(693, 69)])).toEqual([1, 2, 3, 4])
  })

  it('égalité parfaite : même place, la suivante saute (1, 2, 2, 4)', () => {
    expect(sportingPositions([row(831, 93), row(813, 90), row(813, 90), row(693, 69)])).toEqual([1, 2, 2, 4])
  })

  it('mêmes points mais positions exactes différentes : départagés, pas d’égalité', () => {
    expect(sportingPositions([row(813, 91), row(813, 90)])).toEqual([1, 2])
  })

  it('égalité à trois en tête', () => {
    expect(sportingPositions([row(500, 40), row(500, 40), row(500, 40), row(400, 30)])).toEqual([1, 1, 1, 4])
  })

  it('classement vide', () => {
    expect(sportingPositions([])).toEqual([])
  })
})

describe('sportingPositions — classements sans points (#275)', () => {
  it('ligue neuve, tout le monde à 0 : ordre du classement, pas trois « 1er »', () => {
    expect(sportingPositions([row(0, 0), row(0, 0), row(0, 0)])).toEqual([1, 2, 3])
  })

  it('un seul joueur a marqué : les autres suivent dans l’ordre', () => {
    expect(sportingPositions([row(50, 3), row(0, 0), row(0, 0)])).toEqual([1, 2, 3])
  })
})
