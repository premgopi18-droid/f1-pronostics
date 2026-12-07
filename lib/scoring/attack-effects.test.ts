import { describe, it, expect } from 'vitest'
import { blockedDriverPoints, wildCardStolenPoints } from './attack-effects'

describe('wildCardStolenPoints', () => {
  it.each([
    [17, 8],  // exemple des specs : la victime garde 9, l'attaquant reçoit 8
    [40, 20],
    [1, 0],
    [0, 0],
  ])('%i pts sur la séance → %i volés', (victimPoints, stolen) => {
    expect(wildCardStolenPoints(victimPoints)).toBe(stolen)
  })
})

describe('blockedDriverPoints', () => {
  const breakdown = [{ code: 'VER', pts: 25 }, { code: 'NOR', pts: 0 }]

  it('les points de position du pilote dans le prono', () => {
    expect(blockedDriverPoints(breakdown, 'VER')).toBe(25)
  })

  it('pilote à 0 pt ou absent du prono → 0', () => {
    expect(blockedDriverPoints(breakdown, 'NOR')).toBe(0)
    expect(blockedDriverPoints(breakdown, 'HAM')).toBe(0)
  })
})
