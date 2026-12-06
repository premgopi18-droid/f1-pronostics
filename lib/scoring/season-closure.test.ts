import { describe, it, expect } from 'vitest'
import {
  GP_STUCK_AFTER_MS,
  assessSeasonCompletion,
  checkOfficialStandings,
  computeLeagueSeasonScores,
  findStuckRounds,
  type ChampionshipStandings,
  type SeasonGPStatus,
  type StandingsSnapshot,
} from './season-closure'
import { SEASON_PODIUM_BONUS } from './constants'

const snapshot = (round: number | null, totalPoints: number, codes: string[]): StandingsSnapshot => ({
  round,
  totalPoints,
  positions: new Map(codes.map((code, index) => [code, index + 1])),
})

const championship = (round: number | null, driverPoints: number, constructorPoints = driverPoints): ChampionshipStandings => ({
  drivers:      snapshot(round, driverPoints, ['ANT', 'VER', 'NOR']),
  constructors: snapshot(round, constructorPoints, ['MERCEDES', 'MCLAREN']),
})

const FINALIZED = '2026-12-07T08:00:00Z'
const gp = (round: number, scoringFinalizedAt: string | null, weekendStartsAt: string | null = null): SeasonGPStatus =>
  ({ round, scoringFinalizedAt, weekendStartsAt })

describe('assessSeasonCompletion', () => {
  it('calendrier vide → no-calendar', () => {
    expect(assessSeasonCompletion([])).toEqual({ status: 'no-calendar' })
  })

  it('dernier GP pas encore finalisé (items, délai commissaires) → gps-pending', () => {
    expect(assessSeasonCompletion([gp(22, FINALIZED), gp(23, null)])).toEqual({ status: 'gps-pending' })
  })

  it('un GP antérieur encore ouvert → gps-pending, même si le dernier est finalisé', () => {
    expect(assessSeasonCompletion([gp(12, null), gp(23, FINALIZED)])).toEqual({ status: 'gps-pending' })
  })

  it('tous les GP finalisés → complete, manche finale = la plus haute (ordre indifférent)', () => {
    expect(assessSeasonCompletion([gp(23, FINALIZED), gp(1, FINALIZED), gp(22, FINALIZED)]))
      .toEqual({ status: 'complete', finalRound: 23 })
  })
})

describe('findStuckRounds', () => {
  const now = Date.parse('2026-12-20T12:00:00Z')
  const daysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString()

  it('GP non finalisé dont le week-end date de plus de 7 jours → bloqué', () => {
    expect(findStuckRounds([gp(12, null, daysAgo(30)), gp(23, null, daysAgo(8))], now)).toEqual([12, 23])
  })

  it('GP en cours (moins de 7 jours), finalisé, ou sans date → pas bloqué', () => {
    expect(findStuckRounds([
      gp(23, null, daysAgo(2)),
      gp(22, FINALIZED, daysAgo(30)),
      gp(21, null, null),
    ], now)).toEqual([])
  })

  it('pile au seuil → pas encore bloqué', () => {
    expect(findStuckRounds([gp(5, null, new Date(now - GP_STUCK_AFTER_MS).toISOString())], now)).toEqual([])
  })
})

describe('checkOfficialStandings', () => {
  const previous = championship(22, 2438)
  const race = (points: number) => ({ raceClassified: true, points })

  it('hausse exactement égale aux points de la manche, WDC et WCC → ok', () => {
    expect(checkOfficialStandings(championship(23, 2540), previous, 23, race(102))).toBe('ok')
  })

  it('Abu Dhabi 2026 en direct : manche 23 annoncée, 2438 pts comme la 22, course pas classée → stale', () => {
    expect(checkOfficialStandings(championship(23, 2438), previous, 23, { raceClassified: false, points: 0 }))
      .toBe('stale')
  })

  it('course classée mais classement pas encore mis à jour → stale', () => {
    expect(checkOfficialStandings(championship(23, 2438), previous, 23, race(102))).toBe('stale')
  })

  it('week-end sprint : sprint intégré mais pas la course → stale (une simple hausse ne suffit pas)', () => {
    // 2024 manche 21 : sprint 36 pts + course 102 pts.
    expect(checkOfficialStandings(championship(23, 2438 + 36), previous, 23, race(36 + 102))).toBe('stale')
    expect(checkOfficialStandings(championship(23, 2438 + 138), previous, 23, race(138))).toBe('ok')
  })

  it('course à 0 point (moins de 2 tours sous drapeau vert) → ok si le total n’a pas bougé', () => {
    expect(checkOfficialStandings(championship(23, 2438), previous, 23, race(0))).toBe('ok')
  })

  it('WDC à jour mais WCC pas encore → stale', () => {
    expect(checkOfficialStandings(championship(23, 2540, 2438), previous, 23, race(102))).toBe('stale')
  })

  it('manche annoncée différente ou inconnue → stale', () => {
    expect(checkOfficialStandings(championship(22, 2540), previous, 23, race(102))).toBe('stale')
    expect(checkOfficialStandings(championship(null, 2540), previous, 23, race(102))).toBe('stale')
  })

  it('un classement courant vide → unavailable', () => {
    const current = { ...championship(23, 2540), constructors: snapshot(23, 0, []) }
    expect(checkOfficialStandings(current, previous, 23, race(102))).toBe('unavailable')
  })

  it('manche précédente vide (numérotation divergente) → unavailable, jamais comparée à 0', () => {
    const emptyPrevious = { drivers: snapshot(null, 0, []), constructors: snapshot(null, 0, []) }
    expect(checkOfficialStandings(championship(23, 2540), emptyPrevious, 23, race(102))).toBe('unavailable')
  })

  it('saison d’une seule manche (pas de manche précédente) → le total doit égaler la manche', () => {
    expect(checkOfficialStandings(championship(1, 102), null, 1, race(102))).toBe('ok')
    expect(checkOfficialStandings(championship(1, 0), null, 1, race(102))).toBe('stale')
  })

  it('demi-points (course raccourcie) → comparaison tolérante aux flottants', () => {
    expect(checkOfficialStandings(championship(23, 2438 + 50.5), previous, 23, race(0.1 + 50.4))).toBe('ok')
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
