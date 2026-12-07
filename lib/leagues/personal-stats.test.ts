import { describe, it, expect } from 'vitest'
import {
  MIN_PICKS_FOR_PROFITABILITY,
  buildPersonalStats,
  statsPeriods,
  type PersonalItemRow,
  type PersonalSessionRow,
  type PersonalStatsInput,
  type RivalScoreRow,
} from './personal-stats'

const ME = 'me'
const TEAMS: Record<string, string> = { VER: 'RED_BULL', TSU: 'RED_BULL', NOR: 'MCLAREN', PIA: 'MCLAREN', STR: 'ASTON_MARTIN', ALO: 'ASTON_MARTIN' }

const session = (overrides: Partial<PersonalSessionRow>): PersonalSessionRow => ({
  season:      2026,
  gpId:        'gp-1',
  gpName:      'Monaco',
  gpRound:     8,
  gpFinalized: true,
  sessionType: 'race',
  finalScore:  0,
  baseScore:   0,
  exactPositions: 0,
  breakdown:   [],
  fastestLapDriver: null,
  ...overrides,
})

const item = (overrides: Partial<PersonalItemRow>): PersonalItemRow => ({
  season: 2026, gpId: 'gp-1', actorId: ME, targetId: null, itemType: 'shield',
  driverCode: null, constructorCode: null, sessionType: null, wasShielded: false, deltaActor: 0, deltaTarget: 0,
  ...overrides,
})

const input = (
  sessions:    PersonalSessionRow[],
  items:       PersonalItemRow[] = [],
  rivalScores: RivalScoreRow[] = [],
): PersonalStatsInput => ({
  viewerId: ME,
  sessions,
  items,
  rivalScores,
  teamOf: (_season, _gp, code) => TEAMS[code] ?? null,
})

/** n pronos d'un pilote à `pts` points chacun, sur des GP distincts. */
const picks = (code: string, count: number, pts: number) =>
  Array.from({ length: count }, (_, index) => session({
    gpId: `gp-${code}-${index}`, breakdown: [{ code, pts }], baseScore: pts, finalScore: pts,
  }))

describe('statsPeriods', () => {
  it('toutes saisons d’abord, puis chaque saison jouée, la plus récente en premier', () => {
    expect(statsPeriods([{ season: 2026 }, { season: 2028 }, { season: 2026 }])).toEqual(['all', 2028, 2026])
  })
})

describe('positions exactes', () => {
  /** Séance à `predicted` positions pronostiquées, dont `exact` exactes. */
  const scored = (season: number, predicted: number, exact: number) => session({
    season,
    exactPositions: exact,
    breakdown: Array.from({ length: predicted }, (_, index) => ({ code: `D${index}`, pts: 0 })),
  })
  const sessions = [scored(2026, 22, 3), scored(2026, 10, 2), scored(2027, 8, 1)]

  it('toutes saisons : somme des positions exactes enregistrées et des positions pronostiquées', () => {
    expect(buildPersonalStats(input(sessions), 'all').exactPositions).toEqual({ count: 6, predicted: 40 })
  })

  it('une saison : seulement ses séances', () => {
    expect(buildPersonalStats(input(sessions), 2027).exactPositions).toEqual({ count: 1, predicted: 8 })
  })

  it('aucune exacte : 0 affiché, pas masqué', () => {
    expect(buildPersonalStats(input([scored(2026, 22, 0)]), 'all').exactPositions).toEqual({ count: 0, predicted: 22 })
  })

  it('aucune séance sur la période : null', () => {
    expect(buildPersonalStats(input(sessions), 2025).exactPositions).toBeNull()
  })
})

describe('meilleur GP', () => {
  it('somme des séances d’un GP finalisé, items compris, détail par séance dans l’ordre du week-end', () => {
    const stats = buildPersonalStats(input([
      session({ gpId: 'mon', gpName: 'Monaco', sessionType: 'race', baseScore: 48, finalScore: 56 }),
      session({ gpId: 'mon', gpName: 'Monaco', sessionType: 'qualifying', baseScore: 38, finalScore: 38 }),
      session({ gpId: 'esp', gpName: 'Espagne', sessionType: 'race', finalScore: 70 }),
      session({ gpId: 'live', gpName: 'Abu Dhabi', sessionType: 'race', finalScore: 200, gpFinalized: false }),
    ]), 'all')
    expect(stats.bestGp).toEqual({
      gpId: 'mon', gpName: 'Monaco', season: 2026, round: 8, points: 94,
      bySession: [{ type: 'qualifying', points: 38 }, { type: 'race', points: 48 }],
      itemPoints: 8,
    })
  })
})

describe('meilleur GP — égalité', () => {
  it('à points égaux, le GP le plus récent l’emporte (saison, puis manche)', () => {
    const stats = buildPersonalStats(input([
      session({ season: 2027, gpId: 'old', gpName: 'Monaco', gpRound: 8, baseScore: 60, finalScore: 60 }),
      session({ season: 2027, gpId: 'new', gpName: 'Silverstone', gpRound: 12, baseScore: 60, finalScore: 60 }),
      session({ season: 2026, gpId: 'older', gpName: 'Abu Dhabi', gpRound: 23, baseScore: 60, finalScore: 60 }),
    ]), 'all')
    expect(stats.bestGp?.gpName).toBe('Silverstone')
  })
})

describe('pilotes et écuries', () => {
  it('points de position + meilleur tour (part du score de base hors positions) + items liés au pilote', () => {
    const stats = buildPersonalStats(input(
      [session({ breakdown: [{ code: 'VER', pts: 25 }, { code: 'NOR', pts: 10 }], baseScore: 42, finalScore: 42, fastestLapDriver: 'VER' })],
      [item({ itemType: 'dnf_prediction', driverCode: 'VER', deltaActor: 8 })],
    ), 'all')
    expect(stats.bestDriver).toEqual({ code: 'VER', points: 25 + 7 + 8, picks: 1, fastestLapPoints: 7, itemPoints: 8, blockedPoints: 0 })
    expect(stats.bestTeam).toMatchObject({ code: 'RED_BULL', points: 40, fastestLapPoints: 7, itemPoints: 8 })
  })

  it('item d’écurie (« It must be the water ») : compté pour l’écurie seulement', () => {
    const stats = buildPersonalStats(input(
      [session({ breakdown: [{ code: 'VER', pts: 5 }], baseScore: 5, finalScore: 5 })],
      [item({ itemType: 'no_points_team', constructorCode: 'ASTON_MARTIN', deltaActor: 12 })],
    ), 'all')
    expect(stats.bestTeam).toMatchObject({ code: 'ASTON_MARTIN', points: 12, picks: 0, itemPoints: 12 })
    expect(stats.bestDriver?.code).toBe('VER')
  })

  it('pilote bloqué par un adversaire : ses points perdus sont déduits du pilote et de son écurie', () => {
    const stats = buildPersonalStats(input(
      [session({ breakdown: [{ code: 'VER', pts: 25 }, { code: 'NOR', pts: 18 }], baseScore: 43, finalScore: 18 })],
      [item({ actorId: 'lea', targetId: ME, itemType: 'block_driver', driverCode: 'VER', deltaTarget: -25 })],
    ), 'all')
    expect(stats.bestDriver).toMatchObject({ code: 'NOR', points: 18 })
    expect(stats.bestTeam).toMatchObject({ code: 'MCLAREN', points: 18 })
    // VER n'est pas « meilleur » (0 pt gardé) ; le blocage reste compté chez l'ennemi.
    expect(stats.enemy).toMatchObject({ userId: 'lea', cost: 25 })
  })

  it('blocage annulé par un bouclier, ou joué par moi : rien de déduit', () => {
    const stats = buildPersonalStats(input(
      [session({ breakdown: [{ code: 'VER', pts: 25 }], baseScore: 25, finalScore: 25 })],
      [
        item({ actorId: 'lea', targetId: ME, itemType: 'block_driver', driverCode: 'VER', deltaTarget: 0 }),
        item({ actorId: ME, targetId: 'lea', itemType: 'block_driver', driverCode: 'VER', deltaTarget: -10 }),
      ],
    ), 'all')
    expect(stats.bestDriver).toMatchObject({ code: 'VER', points: 25, blockedPoints: 0 })
  })

  it('Double points, Wild Card, Bloquer : jamais attribués à un pilote ni une écurie', () => {
    const stats = buildPersonalStats(input(
      [session({ breakdown: [{ code: 'NOR', pts: 3 }], baseScore: 3, finalScore: 3 })],
      [
        item({ itemType: 'double_points', deltaActor: 30 }),
        item({ itemType: 'wild_card', targetId: 'lea', deltaActor: 20, deltaTarget: -20 }),
      ],
    ), 'all')
    expect(stats.bestDriver).toMatchObject({ code: 'NOR', points: 3 })
  })

  it(`moins rentable : le moins de points par prono, seulement à partir de ${MIN_PICKS_FOR_PROFITABILITY} pronos`, () => {
    const stats = buildPersonalStats(input([
      ...picks('STR', MIN_PICKS_FOR_PROFITABILITY, 1),          // 1 pt / prono
      ...picks('NOR', MIN_PICKS_FOR_PROFITABILITY + 2, 10),     // 10 pts / prono
      ...picks('ALO', MIN_PICKS_FOR_PROFITABILITY - 1, 0),      // 0 pt mais pas assez choisi
    ]), 'all')
    expect(stats.worstDriver).toMatchObject({ code: 'STR', picks: MIN_PICKS_FOR_PROFITABILITY, points: MIN_PICKS_FOR_PROFITABILITY })
    expect(stats.worstTeam?.code).toBe('ASTON_MARTIN')
  })

  it('personne choisi assez souvent → pas de « moins rentable »', () => {
    expect(buildPersonalStats(input(picks('STR', 2, 0)), 'all').worstDriver).toBeNull()
  })

  it('écurie inconnue pour un pilote : le pilote compte, l’écurie non', () => {
    const stats = buildPersonalStats(input([session({ breakdown: [{ code: 'XXX', pts: 9 }], baseScore: 9, finalScore: 9 })]), 'all')
    expect(stats.bestDriver?.code).toBe('XXX')
    expect(stats.bestTeam).toBeNull()
  })
})

describe('rivalités', () => {
  it('pire ennemi : le joueur qui m’a pris le plus de points, avec le détail des attaques', () => {
    const stats = buildPersonalStats(input([], [
      item({ actorId: 'lea', targetId: ME, itemType: 'wild_card', deltaTarget: -15 }),
      item({ actorId: 'lea', targetId: ME, itemType: 'wild_card', deltaTarget: -10 }),
      item({ actorId: 'lea', targetId: ME, itemType: 'block_driver', deltaTarget: -6 }),
      item({ actorId: 'karim', targetId: ME, itemType: 'block_driver', deltaTarget: -12 }),
    ]), 'all')
    expect(stats.enemy).toEqual({
      userId: 'lea', cost: 31, cancelled: 0, attempted: 31, attacks: 3,
      byItem: [{ itemType: 'wild_card', count: 2 }, { itemType: 'block_driver', count: 1 }],
    })
    // Sans bouclier, le plus « sournois » est le même joueur : pas de carte traître.
    expect(stats.traitor).toBeNull()
  })

  it('meilleur adversaire : celui à qui j’ai pris le plus ; une attaque sans effet compte comme attaque', () => {
    const stats = buildPersonalStats(input([], [
      item({ targetId: 'karim', itemType: 'wild_card', deltaActor: 24, deltaTarget: -24 }),
      item({ targetId: 'karim', itemType: 'block_driver', driverCode: 'STR', deltaTarget: 0 }),
      item({ targetId: 'lea', itemType: 'block_driver', deltaTarget: -5 }),
    ]), 'all')
    expect(stats.adversary).toMatchObject({ userId: 'karim', cost: 24, attacks: 2 })
    expect(stats.prey).toBeNull()
  })

  it('personne ne m’a attaqué → ni ennemi ni traître', () => {
    const stats = buildPersonalStats(input([]), 'all')
    expect(stats.enemy).toBeNull()
    expect(stats.traitor).toBeNull()
    expect(stats.attackedBy).toBe(false)
    expect(stats.attackedOthers).toBe(false)
  })

  it('attaque sans effet (pilote bloqué à 0 pt) : pas d’ennemi, mais l’attaque est signalée', () => {
    const stats = buildPersonalStats(input([], [
      item({ actorId: 'lea', targetId: ME, itemType: 'block_driver', driverCode: 'STR', deltaTarget: 0 }),
    ]), 'all')
    expect(stats.enemy).toBeNull()
    expect(stats.traitor).toBeNull()
    expect(stats.attackedBy).toBe(true)
    expect(stats.attackedOthers).toBe(false)
  })
})

describe('rivalités — boucliers (#287)', () => {
  // Cas réel (Les Théoristes 2026), vu par Premou : Lenux tente une Wild Card sur sa
  // course d'Italie (40 pts) annulée par son bouclier ; Victor lui en vole 14 au Brésil.
  // Premou vole 14 pts à Lenux (Wild Card, Brésil) et en bloque 5 à Victor (VER).
  const italy = session({ gpId: 'ita', sessionType: 'race', baseScore: 40, finalScore: 40, breakdown: [{ code: 'VER', pts: 25 }] })
  const premouView = input([italy], [
    item({ gpId: 'ita', actorId: 'lenux', targetId: ME, itemType: 'wild_card', sessionType: 'race', wasShielded: true }),
    item({ gpId: 'bra', actorId: 'victor', targetId: ME, itemType: 'wild_card', sessionType: 'race', deltaActor: 14, deltaTarget: -14 }),
    item({ gpId: 'bra', actorId: ME, targetId: 'lenux', itemType: 'wild_card', sessionType: 'race', deltaActor: 14, deltaTarget: -14 }),
    item({ gpId: 'lvg', actorId: ME, targetId: 'victor', itemType: 'block_driver', sessionType: 'race', driverCode: 'VER', deltaTarget: -5 }),
  ])

  it('cas réel, vu par Premou : ennemi Victor, adversaire Lenux, traître Lenux (20 pts tentés, tous évités)', () => {
    const stats = buildPersonalStats(premouView, 'all')
    expect(stats.enemy).toMatchObject({ userId: 'victor', cost: 14, cancelled: 0 })
    expect(stats.adversary).toMatchObject({ userId: 'lenux', cost: 14 })
    expect(stats.traitor).toMatchObject({ userId: 'lenux', cost: 0, cancelled: 20, attempted: 20, attacks: 1 })
    // La proie serait Lenux, déjà meilleur adversaire : pas de carte.
    expect(stats.prey).toBeNull()
  })

  it('cas réel, vu par Lenux : proie Premou, grâce au score de la cible lu pour l’attaque annulée', () => {
    const stats = buildPersonalStats({
      ...input([], [
        item({ gpId: 'ita', actorId: ME, targetId: 'premou', itemType: 'wild_card', sessionType: 'race', wasShielded: true }),
        item({ gpId: 'bra', actorId: 'premou', targetId: ME, itemType: 'wild_card', sessionType: 'race', deltaTarget: -14 }),
        item({ gpId: 'lvg', actorId: ME, targetId: 'victor', itemType: 'block_driver', sessionType: 'race', driverCode: 'NOR', deltaTarget: -5 }),
        item({ gpId: 'lvg', actorId: 'victor', targetId: ME, itemType: 'block_driver', sessionType: 'race', driverCode: 'PIA', deltaTarget: -1 }),
      ], [{ userId: 'premou', gpId: 'ita', sessionType: 'race', baseScore: 40, breakdown: [] }]),
    }, 'all')
    expect(stats.enemy).toMatchObject({ userId: 'premou', cost: 14 })
    expect(stats.adversary).toMatchObject({ userId: 'victor', cost: 5 })
    expect(stats.prey).toMatchObject({ userId: 'premou', cost: 0, cancelled: 20, attempted: 20 })
    expect(stats.traitor).toBeNull()
  })

  it('Bloquer annulé : les points du pilote visé dans le prono de la cible, sur la séance visée', () => {
    const stats = buildPersonalStats(input(
      [italy, session({ gpId: 'ita', sessionType: 'qualifying', breakdown: [{ code: 'VER', pts: 9 }] })],
      [item({ gpId: 'ita', actorId: 'lea', targetId: ME, itemType: 'block_driver', sessionType: 'race', driverCode: 'VER', wasShielded: true })],
    ), 'all')
    expect(stats.traitor).toMatchObject({ userId: 'lea', cancelled: 25 })
    expect(stats.enemy).toBeNull()
  })

  it('cible sans score sur la séance visée : 0 pt annulé, l’attaque compte quand même', () => {
    const stats = buildPersonalStats(input([], [
      item({ gpId: 'ita', actorId: ME, targetId: 'lea', itemType: 'wild_card', sessionType: 'race', wasShielded: true }),
      item({ gpId: 'ita', actorId: 'lea', targetId: ME, itemType: 'wild_card', sessionType: 'race', wasShielded: true }),
    ]), 'all')
    // Rien de tenté en points : pas de carte, ni de coût ni sournoise.
    expect(stats.prey).toBeNull()
    expect(stats.traitor).toBeNull()
    expect(stats.adversary).toBeNull()
  })

  it('ennemi et traître identiques : une seule carte, avec les points annulés dans son bilan', () => {
    const stats = buildPersonalStats(input([italy], [
      item({ gpId: 'ita', actorId: 'lea', targetId: ME, itemType: 'wild_card', sessionType: 'race', wasShielded: true }),
      item({ gpId: 'bra', actorId: 'lea', targetId: ME, itemType: 'block_driver', sessionType: 'race', deltaTarget: -5 }),
    ]), 'all')
    expect(stats.enemy).toMatchObject({ userId: 'lea', cost: 5, cancelled: 20, attempted: 25, attacks: 2 })
    expect(stats.traitor).toBeNull()
  })

  it('départage du traître : à total tenté égal, le coût réel l’emporte', () => {
    // Léa : 20 tentés, 0 pris. Karim : 20 tentés, 20 pris.
    const stats = buildPersonalStats(input([italy], [
      item({ gpId: 'ita', actorId: 'lea', targetId: ME, itemType: 'wild_card', sessionType: 'race', wasShielded: true }),
      item({ gpId: 'bra', actorId: 'karim', targetId: ME, itemType: 'wild_card', sessionType: 'race', deltaTarget: -20 }),
    ]), 'all')
    expect(stats.enemy?.userId).toBe('karim')
    // Karim est aussi le plus « sournois » (même tenté, plus de coût) : pas de carte traître.
    expect(stats.traitor).toBeNull()
  })

  it('traître distinct de l’ennemi : plus de points tentés que lui', () => {
    // Léa : 20 tentés, 0 pris. Karim : 12 pris.
    const stats = buildPersonalStats(input([italy], [
      item({ gpId: 'ita', actorId: 'lea', targetId: ME, itemType: 'wild_card', sessionType: 'race', wasShielded: true }),
      item({ gpId: 'bra', actorId: 'karim', targetId: ME, itemType: 'block_driver', sessionType: 'race', deltaTarget: -12 }),
    ]), 'all')
    expect(stats.enemy?.userId).toBe('karim')
    expect(stats.traitor).toMatchObject({ userId: 'lea', attempted: 20 })
  })

  it('une saison ne compte que ses attaques', () => {
    const stats = buildPersonalStats(premouView, 2027)
    expect(stats.traitor).toBeNull()
    expect(stats.enemy).toBeNull()
  })
})

describe('périodes', () => {
  it('une saison donnée ne compte que ses séances et ses items', () => {
    const stats = buildPersonalStats(input(
      [
        session({ season: 2026, gpId: 'a', breakdown: [{ code: 'VER', pts: 25 }], baseScore: 25, finalScore: 25 }),
        session({ season: 2027, gpId: 'b', breakdown: [{ code: 'NOR', pts: 18 }], baseScore: 18, finalScore: 18 }),
      ],
      [item({ season: 2026, actorId: 'lea', targetId: ME, itemType: 'wild_card', deltaTarget: -9 })],
    ), 2027)
    expect(stats.bestDriver?.code).toBe('NOR')
    expect(stats.enemy).toBeNull()
  })
})
