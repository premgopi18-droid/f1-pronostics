import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/f1/jolpica', () => ({
  fetchDriverStandings:      vi.fn(),
  fetchConstructorStandings: vi.fn(),
  fetchRoundPointsAwarded:   vi.fn(),
}))
vi.mock('@/lib/data/season-predictions', () => ({ getAllSeasonPredictions: vi.fn() }))
vi.mock('@/lib/data/scores', () => ({ upsertSeasonScores: vi.fn() }))
vi.mock('@/lib/data/season-closure', () => ({
  claimChampionNotification: vi.fn(),
  getSeasonGPs:              vi.fn(),
  getSeasonRosters:          vi.fn(),
  getSeasonScoreRows:        vi.fn(),
  getSeasonTotals:           vi.fn(),
  isSeasonClosed:            vi.fn(),
  markSeasonClosed:          vi.fn(),
  replaceLeagueSeasonChampions: vi.fn(),
}))
vi.mock('@/lib/push/send', () => ({
  isPushConfigured: vi.fn(),
  prepareGroupPush: vi.fn(),
}))

import { closeSeason } from './close-season'
import { fetchConstructorStandings, fetchDriverStandings, fetchRoundPointsAwarded } from '@/lib/f1/jolpica'
import { getAllSeasonPredictions } from '@/lib/data/season-predictions'
import { upsertSeasonScores } from '@/lib/data/scores'
import {
  claimChampionNotification,
  getSeasonGPs,
  getSeasonRosters,
  getSeasonScoreRows,
  getSeasonTotals,
  isSeasonClosed,
  markSeasonClosed,
  replaceLeagueSeasonChampions,
  type LeagueRoster,
} from '@/lib/data/season-closure'
import { isPushConfigured, prepareGroupPush } from '@/lib/push/send'

const SEASON = 2026
const FINAL_ROUND = 23
const ROUND_POINTS = 102
const FINALIZED = '2026-12-07T08:00:00Z'
// Lundi 7 décembre 2026 : 11 h à Paris (jour) et 3 h à Paris (nuit).
const DAYTIME = Date.parse('2026-12-07T10:00:00Z')
const NIGHT   = Date.parse('2026-12-07T02:00:00Z')

const roster = (name: string, userIds: string[]): LeagueRoster => ({
  name,
  members: userIds.map((userId) => ({
    user_id:  userId,
    is_admin: false,
    profile:  { pseudo: userId, avatarKey: null, avatarUrl: null },
  })),
})

// Classement Jolpica après une manche : chaque manche distribue ROUND_POINTS.
const standingsAfter = (codes: string[]) => async (_season: number, round: number) => ({
  round,
  totalPoints: round * ROUND_POINTS,
  positions:   new Map(codes.map((code, index) => [code, index + 1])),
})

// Jolpica annonce la manche finale mais avec les points de la précédente.
const staleStandings = async (_season: number, round: number) => ({
  round,
  totalPoints: (FINAL_ROUND - 1) * ROUND_POINTS,
  positions:   new Map([['VER', 1]]),
})

const send = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  // Par défaut : saison terminée, Jolpica à jour, deux ligues dont une sans aucun point.
  vi.mocked(isSeasonClosed).mockResolvedValue(false)
  vi.mocked(getSeasonGPs).mockResolvedValue([
    { round: 22, scoringFinalizedAt: FINALIZED, weekendStartsAt: '2026-11-27T13:30:00Z' },
    { round: FINAL_ROUND, scoringFinalizedAt: FINALIZED, weekendStartsAt: '2026-12-05T14:00:00Z' },
  ])
  vi.mocked(fetchDriverStandings).mockImplementation(standingsAfter(['VER', 'NOR', 'LEC']))
  vi.mocked(fetchConstructorStandings).mockImplementation(standingsAfter(['MCLAREN', 'RED_BULL']))
  vi.mocked(fetchRoundPointsAwarded).mockResolvedValue({ raceClassified: true, points: ROUND_POINTS })
  vi.mocked(getAllSeasonPredictions).mockImplementation(async (_season, type) =>
    type === 'wdc' ? new Map([['lea', ['VER', 'NOR', 'LEC']]]) : new Map(),
  )
  vi.mocked(getSeasonRosters).mockResolvedValue(new Map([
    ['league-a', roster('Les Pole Sitters', ['lea', 'me'])],
    ['league-b', roster('Ligue dormante', ['idle'])],
  ]))
  vi.mocked(getSeasonScoreRows).mockResolvedValue(new Map([
    ['league-a', [
      { user_id: 'lea', final_score: 500, exact_positions: 40 },
      { user_id: 'me',  final_score: 520, exact_positions: 38 },
    ]],
  ]))
  vi.mocked(getSeasonTotals).mockResolvedValue(new Map([
    ['league-a', [{ user_id: 'lea', total: 70 }, { user_id: 'me', total: 0 }]],
  ]))
  vi.mocked(isPushConfigured).mockReturnValue(true)
  vi.mocked(prepareGroupPush).mockResolvedValue(send)
  vi.mocked(claimChampionNotification).mockResolvedValue(true)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('closeSeason — garde-fous (rien n’est écrit)', () => {
  it('saison déjà clôturée → une seule lecture, sans appel Jolpica', async () => {
    vi.mocked(isSeasonClosed).mockResolvedValue(true)
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'already-closed' })
    expect(getSeasonGPs).not.toHaveBeenCalled()
    expect(fetchDriverStandings).not.toHaveBeenCalled()
  })

  it('calendrier vide → no-calendar', async () => {
    vi.mocked(getSeasonGPs).mockResolvedValue([])
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'no-calendar' })
  })

  it('un GP pas finalisé → gps-pending, sans appel Jolpica ni alerte s’il est récent', async () => {
    vi.mocked(getSeasonGPs).mockResolvedValue([
      { round: FINAL_ROUND, scoringFinalizedAt: null, weekendStartsAt: '2026-12-05T14:00:00Z' },
    ])
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'gps-pending' })
    expect(fetchDriverStandings).not.toHaveBeenCalled()
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('un GP bloqué depuis plus de 7 jours → gps-pending et alerte dans les logs', async () => {
    vi.mocked(getSeasonGPs).mockResolvedValue([
      { round: 12, scoringFinalizedAt: null, weekendStartsAt: '2026-07-24T13:30:00Z' },
      { round: FINAL_ROUND, scoringFinalizedAt: FINALIZED, weekendStartsAt: '2026-12-05T14:00:00Z' },
    ])
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'gps-pending' })
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('manches 12'))
  })

  it('la nuit à Paris → quiet-hours, sans appel Jolpica ni push', async () => {
    expect(await closeSeason(SEASON, { now: NIGHT })).toEqual({ status: 'quiet-hours' })
    expect(fetchDriverStandings).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('compare la manche finale à la précédente et aux points distribués par la manche', async () => {
    await closeSeason(SEASON, { now: DAYTIME })
    expect(fetchDriverStandings).toHaveBeenCalledWith(SEASON, FINAL_ROUND)
    expect(fetchDriverStandings).toHaveBeenCalledWith(SEASON, FINAL_ROUND - 1)
    expect(fetchConstructorStandings).toHaveBeenCalledWith(SEASON, FINAL_ROUND - 1)
    expect(fetchRoundPointsAwarded).toHaveBeenCalledWith(SEASON, FINAL_ROUND)
  })

  it('Jolpica annonce la manche finale avec les points de la précédente → standings-stale, rien d’écrit', async () => {
    vi.mocked(fetchDriverStandings).mockImplementation(staleStandings)
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'standings-stale' })
    expect(upsertSeasonScores).not.toHaveBeenCalled()
    expect(claimChampionNotification).not.toHaveBeenCalled()
    expect(markSeasonClosed).not.toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalled()
  })

  it('classement vide → standings-unavailable, même en forçant', async () => {
    vi.mocked(fetchConstructorStandings).mockResolvedValue({ round: null, totalPoints: 0, positions: new Map() })
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'standings-unavailable' })
    expect(await closeSeason(SEASON, { force: true, now: DAYTIME })).toEqual({ status: 'standings-unavailable' })
    expect(upsertSeasonScores).not.toHaveBeenCalled()
  })
})

describe('closeSeason — clôture', () => {
  it('écrit les points de chaque ligue, annonce le champion, puis pose le marqueur', async () => {
    const outcome = await closeSeason(SEASON, { now: DAYTIME })

    expect(outcome).toEqual({
      status:              'closed',
      leaguesScored:       2,
      championsAnnounced:  1,
      totalWdcPredictions: 1,
      totalWccPredictions: 0,
    })
    expect(upsertSeasonScores).toHaveBeenCalledTimes(2)
    expect(upsertSeasonScores).toHaveBeenCalledWith('league-a', SEASON, [
      expect.objectContaining({ userId: 'lea', wdcBonus: expect.any(Number) }),
      { userId: 'me', wdcScore: 0, wdcBonus: 0, wccScore: 0, wccBonus: 0 },
    ])
    expect(upsertSeasonScores).toHaveBeenCalledWith('league-b', SEASON, [
      { userId: 'idle', wdcScore: 0, wdcBonus: 0, wccScore: 0, wccBonus: 0 },
    ])

    // Ligue dormante : personne n'a marqué, donc ni lecture, ni claim, ni push.
    expect(prepareGroupPush).toHaveBeenCalledTimes(1)
    expect(prepareGroupPush).toHaveBeenCalledWith(['lea', 'me'])
    expect(claimChampionNotification).toHaveBeenCalledTimes(1)
    expect(claimChampionNotification).toHaveBeenCalledWith('league-a', SEASON)

    // Le même push, sans nom, à tous les membres de la ligue (suspense).
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith({
      title: '🏁 Les Pole Sitters : la saison 2026 est bouclée !',
      body:  expect.any(String),
      url:   '/leagues/league-a/palmares?from=push',
    })

    // Ordre : lecture des abonnés → claim → envoi → marqueur.
    const order = (mock: unknown) => vi.mocked(mock as () => void).mock.invocationCallOrder[0]
    expect(order(prepareGroupPush)).toBeLessThan(order(claimChampionNotification))
    expect(order(claimChampionNotification)).toBeLessThan(order(send))
    expect(order(send)).toBeLessThan(order(markSeasonClosed))
    expect(markSeasonClosed).toHaveBeenCalledWith(SEASON)
  })

  it('lecture des abonnés en échec → lève AVANT le claim, le run suivant réessaie', async () => {
    vi.mocked(prepareGroupPush).mockRejectedValue(new Error('push_subscriptions down'))
    await expect(closeSeason(SEASON, { now: DAYTIME })).rejects.toThrow('push_subscriptions down')
    expect(claimChampionNotification).not.toHaveBeenCalled()
    expect(markSeasonClosed).not.toHaveBeenCalled()
  })

  it('saison d’une seule manche → pas de manche précédente à comparer', async () => {
    vi.mocked(getSeasonGPs).mockResolvedValue([{ round: 1, scoringFinalizedAt: FINALIZED, weekendStartsAt: null }])
    expect(await closeSeason(SEASON, { now: DAYTIME })).toMatchObject({ status: 'closed' })
    expect(fetchDriverStandings).toHaveBeenCalledTimes(1)
  })

  it('push déjà revendiqué (re-run, recalcul manuel) → pas de second envoi', async () => {
    vi.mocked(claimChampionNotification).mockResolvedValue(false)
    const outcome = await closeSeason(SEASON, { force: true, now: DAYTIME })
    expect(outcome).toMatchObject({ status: 'closed', championsAnnounced: 0 })
    expect(send).not.toHaveBeenCalled()
  })

  it('force → recalcule même une saison clôturée, même la nuit', async () => {
    vi.mocked(isSeasonClosed).mockResolvedValue(true)
    expect(await closeSeason(SEASON, { force: true, now: NIGHT })).toMatchObject({ status: 'closed' })
    expect(isSeasonClosed).not.toHaveBeenCalled()
    expect(upsertSeasonScores).toHaveBeenCalled()
  })

  it('force → passe outre un contrôle stale (seule issue si le contrôle ne passe jamais), et le trace', async () => {
    vi.mocked(fetchDriverStandings).mockImplementation(staleStandings)
    expect(await closeSeason(SEASON, { force: true, now: DAYTIME })).toMatchObject({ status: 'closed' })
    expect(upsertSeasonScores).toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('forcée'))
  })

  it('mémorise le ou les champions de chaque ligue pour le palmarès, avant l’annonce', async () => {
    await closeSeason(SEASON, { now: DAYTIME })
    expect(replaceLeagueSeasonChampions).toHaveBeenCalledWith('league-a', SEASON, ['lea'])
    // Ligue dormante : aucune ligne (et les éventuelles lignes d'un calcul précédent sont effacées).
    expect(replaceLeagueSeasonChampions).toHaveBeenCalledWith('league-b', SEASON, [])
    const order = (mock: unknown) => vi.mocked(mock as () => void).mock.invocationCallOrder[0]
    expect(order(replaceLeagueSeasonChampions)).toBeLessThan(order(claimChampionNotification))
  })

  it('VAPID absent → points et champions écrits, aucun claim brûlé', async () => {
    vi.mocked(isPushConfigured).mockReturnValue(false)
    expect(await closeSeason(SEASON, { now: DAYTIME })).toMatchObject({ status: 'closed', championsAnnounced: 0 })
    expect(replaceLeagueSeasonChampions).toHaveBeenCalledWith('league-a', SEASON, ['lea'])
    expect(claimChampionNotification).not.toHaveBeenCalled()
    expect(markSeasonClosed).toHaveBeenCalled()
  })

  it('échec en cours de route → pas de marqueur, le run suivant reprend', async () => {
    vi.mocked(upsertSeasonScores).mockRejectedValue(new Error('db down'))
    await expect(closeSeason(SEASON, { now: DAYTIME })).rejects.toThrow('db down')
    expect(markSeasonClosed).not.toHaveBeenCalled()
  })
})

describe('closeSeason — mémorisation des champions', () => {
  it('échec d’écriture des champions → ni claim, ni push, ni marqueur : le run suivant reprend', async () => {
    vi.mocked(replaceLeagueSeasonChampions).mockRejectedValue(new Error('champions down'))
    await expect(closeSeason(SEASON, { now: DAYTIME })).rejects.toThrow('champions down')
    expect(claimChampionNotification).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    expect(markSeasonClosed).not.toHaveBeenCalled()
  })
})
