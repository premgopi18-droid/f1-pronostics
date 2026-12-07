import { describe, it, expect } from 'vitest'
import { buildPersonalStatsPeriods, formatPersonalStats, type PersonalStatsLookups } from './personal-stats-view'
import type { PersonalStats, PersonalStatsInput } from './personal-stats'

const lookups: PersonalStatsLookups = {
  driverName:  (code) => ({ VER: 'Verstappen', STR: 'Stroll' })[code] ?? code,
  driverColor: () => '#3671C6',
  teamName:    (code) => ({ RED_BULL: 'Red Bull' })[code] ?? code,
  teamColor:   () => '#3671C6',
  profile:     (userId) => ({ pseudo: userId === 'lea' ? 'Léa-GP' : '?', avatarKey: null, avatarUrl: null }),
}

const EMPTY: PersonalStats = {
  exactPositions: null, bestGp: null, bestDriver: null, bestTeam: null, worstDriver: null, worstTeam: null, enemy: null, adversary: null,
}

/** Espaces insécables d'Intl (milliers, signes) ramenés à des espaces simples. */
const plain = (text: string | null | undefined) => text?.replace(/[  ]/g, ' ')

describe('formatPersonalStats', () => {
  it('positions exactes : nombre, puis taux arrondi sur les positions pronostiquées', () => {
    const view = formatPersonalStats({ ...EMPTY, exactPositions: { count: 47, predicted: 1392 } }, lookups, 'all')
    expect(view.exactPositions?.count).toBe('47')
    expect(plain(view.exactPositions?.detail)).toBe('3 % de tes 1 392 positions pronostiquées')
  })

  it.each([
    [0, 22, '0 %'],
    [1, 250, '1 %'],     // 0,4 % : jamais « 0 % » à côté d'une exacte
    [199, 200, '99 %'],  // 99,5 % : jamais « 100 % » tant que tout n'est pas exact
    [22, 22, '100 %'],
  ])('taux de %i sur %i : %s', (count, predicted, rate) => {
    const view = formatPersonalStats({ ...EMPTY, exactPositions: { count, predicted } }, lookups, 'all')
    expect(plain(view.exactPositions?.detail)?.startsWith(`${rate} de tes`)).toBe(true)
  })

  it('pas de positions pronostiquées : pas de carte', () => {
    expect(formatPersonalStats(EMPTY, lookups, 'all').exactPositions).toBeNull()
  })

  it('meilleur GP : séances dans l’ordre puis l’effet des items, signé', () => {
    const view = formatPersonalStats({
      ...EMPTY,
      bestGp: {
        gpId: 'bak', gpName: 'Bakou', season: 2027, round: 17, points: 101, itemPoints: 8,
        bySession: [{ type: 'qualifying', points: 41 }, { type: 'race', points: 52 }],
      },
    }, lookups, 'all')
    expect(view.bestGp).toEqual({ title: 'Bakou 2027', points: '101', detail: 'Qualifs 41 · Course 52 · items +8' })
  })

  it('meilleur GP sans item : pas de mention des items', () => {
    const view = formatPersonalStats({
      ...EMPTY,
      bestGp: { gpId: 'mon', gpName: 'Monaco', season: 2026, round: 8, points: 94, itemPoints: 0, bySession: [{ type: 'race', points: 94 }] },
    }, lookups, 'all')
    expect(view.bestGp?.detail).toBe('Course 94')
  })

  it('pilote : total, pronos, part du meilleur tour et des items', () => {
    const view = formatPersonalStats({
      ...EMPTY,
      bestDriver: { code: 'VER', points: 1184, picks: 128, fastestLapPoints: 63, itemPoints: 16, blockedPoints: 5 },
    }, lookups, 'all')
    expect(plain(view.bestDriver?.value)).toBe('1 184')
    expect(view.bestDriver).toMatchObject({ name: 'Verstappen', unit: 'pts', detail: '128 pronos · dont 63 de meilleur tour, 16 d\'items · 5 pts bloqués' })
  })

  it('écurie portée par un seul item : pas de « 0 prono »', () => {
    const view = formatPersonalStats({
      ...EMPTY,
      bestTeam: { code: 'RED_BULL', points: 12, picks: 0, fastestLapPoints: 0, itemPoints: 12, blockedPoints: 0 },
    }, lookups, 'all')
    expect(view.bestTeam?.detail).toBe('dont 12 d\'items')
  })

  it('moins rentable : points par prono avec une décimale', () => {
    const view = formatPersonalStats({
      ...EMPTY,
      worstDriver: { code: 'STR', points: 6, picks: 19, fastestLapPoints: 0, itemPoints: 0, blockedPoints: 0 },
    }, lookups, 'all')
    expect(view.worstDriver).toMatchObject({ name: 'Stroll', value: '0,3', unit: 'pt / prono', detail: '19 pronos' })
  })

  it('rival : pseudo, points, attaques détaillées (×n seulement au-delà d’une)', () => {
    const view = formatPersonalStats({
      ...EMPTY,
      enemy: { userId: 'lea', points: 31, attacks: 3, byItem: [{ itemType: 'wild_card', count: 2 }, { itemType: 'block_driver', count: 1 }] },
    }, lookups, 'all')
    expect(view.enemy).toEqual({
      profile: { pseudo: 'Léa-GP', avatarKey: null, avatarUrl: null },
      points:  '31',
      detail:  '3 attaques · Wild Card ×2, Bloquer',
    })
  })
})

describe('buildPersonalStatsPeriods', () => {
  it('« Toutes » d’abord (choix par défaut), puis chaque saison', () => {
    const input: PersonalStatsInput = {
      viewerId: 'me',
      items: [],
      teamOf: () => null,
      sessions: [2026, 2027].map((season) => ({
        season, gpId: `gp-${season}`, gpName: 'Monaco', gpRound: 8, gpFinalized: true, sessionType: 'race' as const,
        finalScore: 10, baseScore: 10, exactPositions: 0, breakdown: [{ code: 'VER', pts: 10 }], fastestLapDriver: null,
      })),
    }
    const periods = buildPersonalStatsPeriods(input, lookups)
    expect(periods.map((period) => [period.key, period.label])).toEqual([['all', 'Toutes'], ['2027', '2027'], ['2026', '2026']])
    expect(periods[1].note).toContain('Saison 2027 seulement')
    expect(periods[0].view.bestDriver?.value).toBe('20')
  })
})
