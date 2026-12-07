import { describe, it, expect } from 'vitest'
import { buildPersonalStatsPeriods, formatPersonalStats, hasPersonalStats, type PersonalStatsLookups } from './personal-stats-view'
import type { PersonalStats, PersonalStatsInput } from './personal-stats'

const lookups: PersonalStatsLookups = {
  driverName:  (code) => ({ VER: 'Verstappen', STR: 'Stroll' })[code] ?? code,
  driverColor: () => '#3671C6',
  teamName:    (code) => ({ RED_BULL: 'Red Bull' })[code] ?? code,
  teamColor:   () => '#3671C6',
  profile:     (userId) => ({ pseudo: userId === 'lea' ? 'Léa-GP' : '?', avatarKey: null, avatarUrl: null }),
}

const EMPTY: PersonalStats = {
  exactPositions: null, bestGp: null, bestDriver: null, bestTeam: null, worstDriver: null, worstTeam: null,
  enemy: null, adversary: null, traitor: null, prey: null, attackedBy: false, attackedOthers: false,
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

  it('pire ennemi sans bouclier : coût réel, sans ligne bouclier, attaques détaillées (×n au-delà d’une)', () => {
    const view = formatPersonalStats({
      ...EMPTY,
      enemy: { userId: 'lea', cost: 31, cancelled: 0, attempted: 31, attacks: 3, byItem: [{ itemType: 'wild_card', count: 2 }, { itemType: 'block_driver', count: 1 }] },
    }, lookups, 'all')
    expect(view.enemy).toEqual({
      profile: { pseudo: 'Léa-GP', avatarKey: null, avatarUrl: null },
      caption: 't\'a coûté',
      points:  '31',
      unit:    'pts',
      attempt: null,
      shield:  null,
      attacks: '3 attaques · Wild Card ×2, Bloquer',
      srLabel: 't\'a coûté 31 points',
    })
  })
})

describe('rivalités et boucliers (#287)', () => {
  const rival = (cost: number, cancelled: number, attacks = 1) => ({
    userId: 'lea', cost, cancelled, attempted: cost + cancelled, attacks, byItem: [{ itemType: 'wild_card', count: attacks }],
  })

  it('pire ennemi avec points annulés : total tenté mis en avant, points évités grâce à ton bouclier', () => {
    const view = formatPersonalStats({ ...EMPTY, enemy: rival(18, 25, 4) }, lookups, 'all')
    expect(view.enemy).toMatchObject({
      caption: 't\'a coûté', points: '18', unit: 'pts',
      attempt: { label: 'a tenté de te prendre', points: '43 pts', srPoints: '43 points' },
      shield:  '25 évités grâce à ton bouclier',
    })
  })

  it('meilleur adversaire avec points annulés : perdus contre son bouclier', () => {
    const view = formatPersonalStats({ ...EMPTY, adversary: rival(12, 19) }, lookups, 'all')
    expect(view.adversary).toMatchObject({
      caption: 'tu lui as coûté', points: '12',
      attempt: { label: 'tu as tenté de lui prendre', points: '31 pts' },
      shield:  '19 perdus contre son bouclier',
    })
  })

  it('traître : total tenté en gros chiffre, tout évité, pas de rappel du total', () => {
    const view = formatPersonalStats({ ...EMPTY, traitor: rival(0, 20) }, lookups, 'all')
    expect(view.traitor).toMatchObject({
      caption: 'a tenté de te prendre', points: '20', unit: 'pts',
      attempt: null, shield: 'tous évités grâce à ton bouclier',
      srLabel: 'a tenté de te prendre 20 points',
    })
  })

  it('proie : tout perdu contre son bouclier', () => {
    const view = formatPersonalStats({ ...EMPTY, prey: rival(0, 20) }, lookups, 'all')
    expect(view.prey).toMatchObject({ caption: 'tu as tenté de lui prendre', points: '20', shield: 'tous perdus contre son bouclier' })
  })

  it.each([
    [0, 'pt', '0 point'],
    [1, 'pt', '1 point'],
    [14, 'pts', '14 points'],
  ])('%i : unité « %s », lu « %s »', (points, unit, words) => {
    const view = formatPersonalStats({ ...EMPTY, traitor: rival(0, points) }, lookups, 'all')
    expect(view.traitor?.unit).toBe(unit)
    expect(view.traitor?.srLabel).toBe(`a tenté de te prendre ${words}`)
  })

  it('un seul point annulé : singulier', () => {
    const view = formatPersonalStats({ ...EMPTY, enemy: rival(5, 1) }, lookups, 'all')
    expect(view.enemy?.shield).toBe('1 évité grâce à ton bouclier')
  })

  it('attaques sans coût : transmises à la vue pour le message des cartes vides', () => {
    const view = formatPersonalStats({ ...EMPTY, attackedBy: true }, lookups, 'all')
    expect(view).toMatchObject({ enemy: null, attackedBy: true, attackedOthers: false })
  })
})

describe('hasPersonalStats', () => {
  it('aucune carte remplie → vide, même si des attaques sans coût ont eu lieu', () => {
    expect(hasPersonalStats(formatPersonalStats({ ...EMPTY, attackedBy: true, attackedOthers: true }, lookups, 'all'))).toBe(false)
  })

  it('une seule carte remplie (ex. un traître) → des stats à montrer', () => {
    const view = formatPersonalStats({
      ...EMPTY,
      traitor: { userId: 'lea', cost: 0, cancelled: 20, attempted: 20, attacks: 1, byItem: [{ itemType: 'wild_card', count: 1 }] },
    }, lookups, 'all')
    expect(hasPersonalStats(view)).toBe(true)
  })
})

describe('buildPersonalStatsPeriods', () => {
  it('« Toutes » d’abord (choix par défaut), puis chaque saison', () => {
    const input: PersonalStatsInput = {
      viewerId: 'me',
      rivalScores: [],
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
