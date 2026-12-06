import { describe, it, expect } from 'vitest'
import {
  buildPalmares,
  type PalmaresGp,
  type PalmaresInput,
  type PalmaresMemberRow,
  type PalmaresScoreRow,
  type PalmaresSeasonTotalRow,
} from './palmares'

const member = (userId: string, season: number): PalmaresMemberRow => ({
  user_id:  userId,
  season,
  is_admin: false,
  profile:  { pseudo: userId, avatarKey: null, avatarUrl: null },
})

const gp = (season: number, round: number, finalized = true): PalmaresGp & { season: number } =>
  ({ id: `gp-${season}-${round}`, name: `GP ${round}`, round, finalized, season })

/** Score d'un membre sur un GP (une séance suffit pour les totaux). */
const score = (userId: string, onGp: ReturnType<typeof gp>, points: number, exact = 0): PalmaresScoreRow => ({
  user_id:         userId,
  season:          onGp.season,
  final_score:     points,
  exact_positions: exact,
  gp:              { id: onGp.id, name: onGp.name, round: onGp.round, finalized: onGp.finalized },
})

const total = (userId: string, season: number, points: number, wdcTotal = 0): PalmaresSeasonTotalRow =>
  ({ user_id: userId, season, total: points, wdcTotal })

const input = (overrides: Partial<PalmaresInput>): PalmaresInput => ({
  members:          [],
  scores:           [],
  seasonTotals:     [],
  currentSeason:    2026,
  currentSeasonGps: [],
  ...overrides,
})

describe('buildPalmares — saisons', () => {
  it('1re saison en cours : aucune saison terminée, podium provisoire, GP final et GP restants', () => {
    const view = buildPalmares(input({
      members: [member('lea', 2026), member('me', 2026), member('karim', 2026), member('nina', 2026)],
      scores:  [
        score('me', gp(2026, 1), 30), score('lea', gp(2026, 1), 20),
        score('karim', gp(2026, 1), 10), score('nina', gp(2026, 1), 5),
      ],
      currentSeasonGps: [
        { name: 'Bahreïn', round: 1, finalized: true },
        { name: 'Abu Dhabi', round: 23, finalized: false },
        { name: 'Qatar', round: 22, finalized: false },
      ],
    }))

    expect(view.closedSeasons).toEqual([])
    expect(view.honours).toEqual([])
    expect(view.currentSeason).toMatchObject({ season: 2026, finalGpName: 'Abu Dhabi', remainingGps: 2 })
    expect(view.currentSeason?.podium.map((standing) => standing.user_id)).toEqual(['me', 'lea', 'karim'])
  })

  it('saison terminée (season_scores présents) : champion avec les points WDC/WCC, dauphin et écart', () => {
    const view = buildPalmares(input({
      members:      [member('lea', 2026), member('me', 2026)],
      scores:       [score('lea', gp(2026, 1), 500, 40), score('me', gp(2026, 1), 520, 38)],
      seasonTotals: [total('lea', 2026, 70), total('me', 2026, 0)],
    }))

    expect(view.currentSeason).toBeNull()
    const [season] = view.closedSeasons
    expect(season.season).toBe(2026)
    expect(season.champions.map((champion) => champion.user_id)).toEqual(['lea'])
    expect(season.runnerUp?.user_id).toBe('me')
    expect(season.margin).toBe(50)
  })

  it('co-champions : dauphin = premier non-champion, écart calculé sur lui', () => {
    const view = buildPalmares(input({
      members:      ['a', 'b', 'c'].map((userId) => member(userId, 2026)),
      scores:       [score('a', gp(2026, 1), 100, 5), score('b', gp(2026, 1), 100, 5), score('c', gp(2026, 1), 80)],
      seasonTotals: [total('a', 2026, 0)],
    }))
    const [season] = view.closedSeasons
    expect(season.champions.map((champion) => champion.user_id)).toEqual(['a', 'b'])
    expect(season.runnerUp?.user_id).toBe('c')
    expect(season.margin).toBe(20)
  })

  it('plusieurs saisons : de la plus récente à la plus ancienne, chacune avec ses propres membres', () => {
    const view = buildPalmares(input({
      currentSeason: 2028,
      members: [
        member('lea', 2026), member('me', 2026),
        member('lea', 2027), member('me', 2027), member('karim', 2027),
        member('lea', 2028), member('me', 2028), member('karim', 2028),
      ],
      scores: [
        score('lea', gp(2026, 1), 100), score('me', gp(2026, 1), 90),
        score('me', gp(2027, 1), 120), score('lea', gp(2027, 1), 110), score('karim', gp(2027, 1), 50),
        score('karim', gp(2028, 1), 40), score('me', gp(2028, 1), 30),
      ],
      seasonTotals: [total('lea', 2026, 0), total('me', 2027, 0)],
    }))

    expect(view.closedSeasons.map((season) => season.season)).toEqual([2027, 2026])
    expect(view.closedSeasons[1].standings.map((standing) => standing.user_id)).toEqual(['lea', 'me'])
    expect(view.currentSeason?.season).toBe(2028)
    expect(view.currentSeason?.podium[0].user_id).toBe('karim')
  })

  it('saison courante sans membres (ligue pas encore reconduite) → pas d’aperçu', () => {
    const view = buildPalmares(input({
      currentSeason: 2027,
      members:       [member('lea', 2026)],
      scores:        [score('lea', gp(2026, 1), 10)],
      seasonTotals:  [total('lea', 2026, 0)],
    }))
    expect(view.currentSeason).toBeNull()
    expect(view.closedSeasons).toHaveLength(1)
  })
})

describe('buildPalmares — tableau d’honneur', () => {
  it('titres puis podiums, co-champions titrés tous les deux, hors podium ignoré', () => {
    const view = buildPalmares(input({
      currentSeason: 2028,
      members: ['a', 'b', 'c', 'd'].flatMap((userId) => [member(userId, 2026), member(userId, 2027)]),
      scores: [
        // 2026 : a champion, puis b, c ; d hors podium.
        score('a', gp(2026, 1), 40), score('b', gp(2026, 1), 30), score('c', gp(2026, 1), 20), score('d', gp(2026, 1), 10),
        // 2027 : b et c co-champions, puis a ; d hors podium.
        score('b', gp(2027, 1), 50, 3), score('c', gp(2027, 1), 50, 3), score('a', gp(2027, 1), 30), score('d', gp(2027, 1), 5),
      ],
      seasonTotals: [total('a', 2026, 0), total('a', 2027, 0)],
    }))

    expect(view.honours.map(({ userId, titles, podiums }) => ({ userId, titles, podiums }))).toEqual([
      { userId: 'b', titles: 1, podiums: 2 },
      { userId: 'c', titles: 1, podiums: 2 },
      { userId: 'a', titles: 1, podiums: 2 },
    ].sort((x, y) => y.titles - x.titles || y.podiums - x.podiums || x.userId.localeCompare(y.userId)))
    expect(view.honours.find((entry) => entry.userId === 'd')).toBeUndefined()
  })
})

describe('buildPalmares — records', () => {
  const recordOf = (view: ReturnType<typeof buildPalmares>, kind: string) =>
    view.records.find((record) => record.kind === kind)

  it('meilleur GP : somme des séances d’un GP finalisé, GP non finalisé ignoré', () => {
    const monaco = { ...gp(2026, 8), name: 'Monaco' }
    const live   = gp(2026, 23, false)
    const view = buildPalmares(input({
      members: [member('karim', 2026), member('lea', 2026)],
      scores: [
        score('karim', monaco, 50), score('karim', monaco, 44), // 94 sur le GP
        score('lea', gp(2026, 3), 80),
        score('lea', live, 200),                                // GP en cours : ignoré
      ],
    }))
    expect(recordOf(view, 'bestGp')).toMatchObject({ value: 94, userId: 'karim', season: 2026, gpName: 'Monaco' })
  })

  it('positions exactes en une saison : max par membre et par saison', () => {
    const view = buildPalmares(input({
      currentSeason: 2027,
      members: [member('lea', 2026), member('me', 2026), member('lea', 2027), member('me', 2027)],
      scores: [
        score('lea', gp(2026, 1), 10, 20), score('lea', gp(2026, 2), 10, 21),
        score('me', gp(2027, 1), 10, 30),
      ],
    }))
    expect(recordOf(view, 'mostExactInSeason')).toMatchObject({ value: 41, userId: 'lea', season: 2026 })
  })

  it('série de GP gagnés : consécutifs dans une saison, coupée par une défaite, jamais à cheval sur deux saisons', () => {
    const view = buildPalmares(input({
      currentSeason: 2027,
      members: ['me', 'lea'].flatMap((userId) => [member(userId, 2026), member(userId, 2027)]),
      scores: [
        // 2026 : me gagne 2, 3, 4 (série de 3), perd le 1 et le 5.
        score('lea', gp(2026, 1), 20), score('me', gp(2026, 1), 10),
        score('me',  gp(2026, 2), 20), score('lea', gp(2026, 2), 10),
        score('me',  gp(2026, 3), 20), score('lea', gp(2026, 3), 10),
        score('me',  gp(2026, 4), 20), score('lea', gp(2026, 4), 10),
        score('lea', gp(2026, 5), 20), score('me', gp(2026, 5), 10),
        // 2027 : lea gagne les deux premiers — sa victoire au GP 5 2026 ne compte pas.
        score('lea', gp(2027, 1), 20), score('me', gp(2027, 1), 10),
        score('lea', gp(2027, 2), 20), score('me', gp(2027, 2), 10),
      ],
    }))
    expect(recordOf(view, 'longestWinStreak')).toMatchObject({
      value: 3, userId: 'me', season: 2026, gpName: 'GP 2', gpEndName: 'GP 4',
    })
  })

  it('série : à égalité sur un GP, chacun des premiers prolonge la sienne ; une seule victoire n’est pas une série', () => {
    const view = buildPalmares(input({
      members: [member('a', 2026), member('b', 2026)],
      scores: [
        score('a', gp(2026, 1), 20), score('b', gp(2026, 1), 20),
        score('a', gp(2026, 2), 20), score('b', gp(2026, 2), 10),
      ],
    }))
    expect(recordOf(view, 'longestWinStreak')).toMatchObject({ value: 2, userId: 'a' })

    const single = buildPalmares(input({
      members: [member('a', 2026)],
      scores:  [score('a', gp(2026, 1), 20)],
    }))
    expect(recordOf(single, 'longestWinStreak')).toBeUndefined()
  })

  it('meilleur prono pilotes et plus gros écart de titre : seulement sur les saisons terminées', () => {
    const view = buildPalmares(input({
      currentSeason: 2028,
      members: ['lea', 'me'].flatMap((userId) => [member(userId, 2026), member(userId, 2027)]),
      scores: [
        score('lea', gp(2026, 1), 100), score('me', gp(2026, 1), 75),
        score('me', gp(2027, 1), 100), score('lea', gp(2027, 1), 90),
      ],
      seasonTotals: [total('lea', 2026, 0, 52), total('me', 2026, 0, 30), total('me', 2027, 0, 61)],
    }))
    expect(recordOf(view, 'bestWdcPrediction')).toMatchObject({ value: 61, userId: 'me', season: 2027 })
    expect(recordOf(view, 'biggestTitleMargin')).toMatchObject({ value: 25, userId: 'lea', season: 2026 })
  })

  it('égalité de record : le premier à l’avoir établi le garde', () => {
    const view = buildPalmares(input({
      currentSeason: 2027,
      members: ['lea', 'me'].flatMap((userId) => [member(userId, 2026), member(userId, 2027)]),
      scores:  [score('lea', gp(2026, 1), 94), score('me', gp(2027, 1), 94)],
    }))
    expect(recordOf(view, 'bestGp')).toMatchObject({ userId: 'lea', season: 2026 })
  })

  it('titre partagé : pas de record d’écart ; records à 0 masqués', () => {
    const view = buildPalmares(input({
      members:      [member('a', 2026), member('b', 2026)],
      scores:       [score('a', gp(2026, 1), 0), score('b', gp(2026, 1), 0)],
      seasonTotals: [total('a', 2026, 10), total('b', 2026, 10)],
    }))
    expect(view.closedSeasons[0].champions).toHaveLength(2)
    expect(recordOf(view, 'biggestTitleMargin')).toBeUndefined()
    expect(recordOf(view, 'bestGp')).toBeUndefined()
  })
})

describe('buildPalmares — cas limites relevés en revue', () => {
  it('saison terminée où personne n’a marqué (ligue dormante) → absente du palmarès, jamais sans champion', () => {
    const view = buildPalmares(input({
      currentSeason: 2027,
      members:      [member('lea', 2026), member('me', 2026)],
      scores:       [score('lea', gp(2026, 1), 0), score('me', gp(2026, 1), 0)],
      seasonTotals: [total('lea', 2026, 0), total('me', 2026, 0)],
    }))
    expect(view.closedSeasons).toEqual([])
    expect(view.honours).toEqual([])
    expect(view.records.find((record) => record.kind === 'biggestTitleMargin')).toBeUndefined()
  })

  it('égalité sur un même GP : détenteur du record choisi de façon déterministe, quel que soit l’ordre des lignes', () => {
    const rows = [score('zoe', gp(2026, 1), 50), score('alice', gp(2026, 1), 50)]
    const forward  = buildPalmares(input({ members: [member('zoe', 2026), member('alice', 2026)], scores: rows }))
    const backward = buildPalmares(input({ members: [member('zoe', 2026), member('alice', 2026)], scores: [...rows].reverse() }))
    const holder = (view: ReturnType<typeof buildPalmares>) => view.records.find((record) => record.kind === 'bestGp')?.userId
    expect(holder(forward)).toBe(holder(backward))
  })
})

describe('buildPalmares — intersaison (#272)', () => {
  it('saison terminée pour toute l’app mais pas de points dans cette ligue (créée en décembre) → aucun aperçu « en cours »', () => {
    const view = buildPalmares(input({
      members:           [member('creator', 2026)],
      currentSeasonOver: true,
      currentSeasonGps:  [{ name: 'Abu Dhabi', round: 23, finalized: true }],
    }))
    expect(view.currentSeason).toBeNull()
    expect(view.closedSeasons).toEqual([])
  })
})

describe('buildPalmares — égalités parfaites (#275)', () => {
  it('deux 3es ex æquo : tous les deux comptent un podium', () => {
    const view = buildPalmares(input({
      members: ['a', 'b', 'c', 'd'].map((userId) => member(userId, 2026)),
      scores: [
        score('a', gp(2026, 1), 40), score('b', gp(2026, 1), 30),
        score('c', gp(2026, 1), 20, 2), score('d', gp(2026, 1), 20, 2),
      ],
      seasonTotals: [total('a', 2026, 0)],
    }))
    const podiums = Object.fromEntries(view.honours.map((entry) => [entry.userId, entry.podiums]))
    expect(podiums).toEqual({ a: 1, b: 1, c: 1, d: 1 })
  })
})

describe('buildPalmares — podiums mérités (#275)', () => {
  it('membres inactifs à 0 point : jamais de podium au tableau d’honneur', () => {
    const view = buildPalmares(input({
      members: ['a', 'b', 'c', 'd', 'e'].map((userId) => member(userId, 2026)),
      scores: [score('a', gp(2026, 1), 100), score('b', gp(2026, 1), 50)],
      seasonTotals: [total('a', 2026, 0)],
    }))
    expect(view.honours.map((entry) => entry.userId).sort()).toEqual(['a', 'b'])
  })
})
