import { describe, it, expect } from 'vitest'
import {
  assessSeasonCompletion,
  checkOfficialStandings,
  computeLeagueSeasonScores,
  type ChampionshipStandings,
  type StandingsSnapshot,
} from './season-closure'
import { SEASON_PODIUM_BONUS } from './constants'

const snapshot = (round: number | null, totalPoints: number, codes: string[]): StandingsSnapshot => ({
  round,
  totalPoints,
  positions: new Map(codes.map((code, index) => [code, index + 1])),
})

const championship = (round: number | null, driverPoints: number, constructorPoints: number): ChampionshipStandings => ({
  drivers:      snapshot(round, driverPoints, ['ANT', 'VER', 'NOR']),
  constructors: snapshot(round, constructorPoints, ['MERCEDES', 'MCLAREN']),
})

const FINALIZED = '2026-12-07T08:00:00Z'

describe('assessSeasonCompletion', () => {
  it('calendrier vide → no-calendar', () => {
    expect(assessSeasonCompletion([])).toEqual({ status: 'no-calendar' })
  })

  it('dernier GP pas encore finalisé (items, délai commissaires) → gps-pending', () => {
    expect(assessSeasonCompletion([
      { round: 22, scoringFinalizedAt: FINALIZED },
      { round: 23, scoringFinalizedAt: null },
    ])).toEqual({ status: 'gps-pending' })
  })

  it('un GP antérieur encore ouvert → gps-pending, même si le dernier est finalisé', () => {
    expect(assessSeasonCompletion([
      { round: 12, scoringFinalizedAt: null },
      { round: 23, scoringFinalizedAt: FINALIZED },
    ])).toEqual({ status: 'gps-pending' })
  })

  it('tous les GP finalisés → complete, manche finale = la plus haute (ordre indifférent)', () => {
    expect(assessSeasonCompletion([
      { round: 23, scoringFinalizedAt: FINALIZED },
      { round: 1,  scoringFinalizedAt: FINALIZED },
      { round: 22, scoringFinalizedAt: FINALIZED },
    ])).toEqual({ status: 'complete', finalRound: 23 })
  })
})

describe('checkOfficialStandings', () => {
  const previous = championship(22, 1980, 1980)

  it('manche finale annoncée et points en hausse sur les deux championnats → ok', () => {
    expect(checkOfficialStandings(championship(23, 2081, 2081), previous, 23)).toBe('ok')
  })

  it('Abu Dhabi 2026 : manche 23 annoncée avec les points de la manche 22 → stale', () => {
    expect(checkOfficialStandings(championship(23, 1980, 1980), previous, 23)).toBe('stale')
  })

  it('WDC à jour mais WCC pas encore → stale', () => {
    expect(checkOfficialStandings(championship(23, 2081, 1980), previous, 23)).toBe('stale')
  })

  it('manche annoncée différente ou inconnue → stale', () => {
    expect(checkOfficialStandings(championship(22, 2081, 2081), previous, 23)).toBe('stale')
    expect(checkOfficialStandings(championship(null, 2081, 2081), previous, 23)).toBe('stale')
  })

  it('un classement vide → unavailable, prioritaire sur stale', () => {
    const current = { ...championship(23, 2081, 2081), constructors: snapshot(23, 0, []) }
    expect(checkOfficialStandings(current, previous, 23)).toBe('unavailable')
  })

  it('saison d’une seule manche (pas de manche précédente) → des points suffisent', () => {
    expect(checkOfficialStandings(championship(1, 101, 101), null, 1)).toBe('ok')
    expect(checkOfficialStandings(championship(1, 0, 0), null, 1)).toBe('stale')
  })

  it('demi-points (course raccourcie) → la hausse fractionnaire compte', () => {
    expect(checkOfficialStandings(championship(23, 1980.5, 1980.5), previous, 23)).toBe('ok')
  })
})

describe('computeLeagueSeasonScores', () => {
  const driverPositions      = new Map([['VER', 1], ['NOR', 2], ['LEC', 3], ['PIA', 4]])
  const constructorPositions = new Map([['MCLAREN', 1], ['RED_BULL', 2], ['FERRARI', 3]])

  it('podium exact WDC et WCC → score + bonus podium des deux côtés', () => {
    const [row] = computeLeagueSeasonScores(
      ['alice'],
      new Map([['alice', ['VER', 'NOR', 'LEC']]]),
      new Map([['alice', ['MCLAREN', 'RED_BULL', 'FERRARI']]]),
      driverPositions,
      constructorPositions,
    )
    expect(row.userId).toBe('alice')
    expect(row.wdcBonus).toBe(SEASON_PODIUM_BONUS)
    expect(row.wccBonus).toBe(SEASON_PODIUM_BONUS)
    expect(row.wdcScore).toBeGreaterThan(0)
    expect(row.wccScore).toBeGreaterThan(0)
  })

  it('membre sans prono saison → 0 partout, mais une ligne quand même', () => {
    expect(computeLeagueSeasonScores(['bob'], new Map(), new Map(), driverPositions, constructorPositions))
      .toEqual([{ userId: 'bob', wdcScore: 0, wdcBonus: 0, wccScore: 0, wccBonus: 0 }])
  })

  it('prono vide traité comme absent', () => {
    const [row] = computeLeagueSeasonScores(
      ['carol'], new Map([['carol', []]]), new Map(), driverPositions, constructorPositions,
    )
    expect(row.wdcScore).toBe(0)
  })

  it('une ligne par membre, dans l’ordre des membres, pronos des non-membres ignorés', () => {
    const rows = computeLeagueSeasonScores(
      ['bob', 'alice'],
      new Map([['alice', ['VER']], ['outsider', ['VER']]]),
      new Map(),
      driverPositions,
      constructorPositions,
    )
    expect(rows.map((row) => row.userId)).toEqual(['bob', 'alice'])
  })
})
