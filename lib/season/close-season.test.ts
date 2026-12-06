import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/f1/jolpica', () => ({
  fetchDriverStandings:      vi.fn(),
  fetchConstructorStandings: vi.fn(),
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
}))
vi.mock('@/lib/push/send', () => ({
  isPushConfigured: vi.fn(),
  sendPushToUsers:  vi.fn(),
}))

import { closeSeason } from './close-season'
import { fetchConstructorStandings, fetchDriverStandings } from '@/lib/f1/jolpica'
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
  type LeagueRoster,
} from '@/lib/data/season-closure'
import { isPushConfigured, sendPushToUsers } from '@/lib/push/send'

const SEASON = 2026
const FINAL_ROUND = 23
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

// Classement Jolpica après une manche : la manche finale distribue 100 pts de plus.
const standingsAfter = (codes: string[]) => async (_season: number, round: number) => ({
  round,
  totalPoints: round * 100,
  positions:   new Map(codes.map((code, index) => [code, index + 1])),
})

beforeEach(() => {
  vi.resetAllMocks()
  // Par défaut : saison terminée, Jolpica à jour, deux ligues dont une sans aucun point.
  vi.mocked(isSeasonClosed).mockResolvedValue(false)
  vi.mocked(getSeasonGPs).mockResolvedValue([
    { round: 22, scoringFinalizedAt: FINALIZED },
    { round: FINAL_ROUND, scoringFinalizedAt: FINALIZED },
  ])
  vi.mocked(fetchDriverStandings).mockImplementation(standingsAfter(['VER', 'NOR', 'LEC']))
  vi.mocked(fetchConstructorStandings).mockImplementation(standingsAfter(['MCLAREN', 'RED_BULL']))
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

  it('un GP pas finalisé → gps-pending, sans appel Jolpica', async () => {
    vi.mocked(getSeasonGPs).mockResolvedValue([
      { round: 22, scoringFinalizedAt: FINALIZED },
      { round: FINAL_ROUND, scoringFinalizedAt: null },
    ])
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'gps-pending' })
    expect(fetchDriverStandings).not.toHaveBeenCalled()
  })

  it('la nuit à Paris → quiet-hours, sans appel Jolpica ni push', async () => {
    expect(await closeSeason(SEASON, { now: NIGHT })).toEqual({ status: 'quiet-hours' })
    expect(fetchDriverStandings).not.toHaveBeenCalled()
    expect(sendPushToUsers).not.toHaveBeenCalled()
  })

  it('compare la manche finale à la précédente', async () => {
    await closeSeason(SEASON, { now: DAYTIME })
    expect(fetchDriverStandings).toHaveBeenCalledWith(SEASON, FINAL_ROUND)
    expect(fetchDriverStandings).toHaveBeenCalledWith(SEASON, FINAL_ROUND - 1)
    expect(fetchConstructorStandings).toHaveBeenCalledWith(SEASON, FINAL_ROUND - 1)
  })

  it('Jolpica annonce la manche finale avec les points de la précédente → standings-stale, rien d’écrit', async () => {
    vi.mocked(fetchDriverStandings).mockImplementation(async (_season, round) => ({
      round,
      totalPoints: 2200, // identique aux deux manches : la course n'est pas intégrée
      positions:   new Map([['VER', 1]]),
    }))
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'standings-stale' })
    expect(upsertSeasonScores).not.toHaveBeenCalled()
    expect(claimChampionNotification).not.toHaveBeenCalled()
    expect(markSeasonClosed).not.toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalled()
  })

  it('classement vide → standings-unavailable', async () => {
    vi.mocked(fetchConstructorStandings).mockResolvedValue({ round: null, totalPoints: 0, positions: new Map() })
    expect(await closeSeason(SEASON, { now: DAYTIME })).toEqual({ status: 'standings-unavailable' })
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

    // Ligue dormante : personne n'a marqué, donc ni claim ni push.
    expect(claimChampionNotification).toHaveBeenCalledTimes(1)
    expect(claimChampionNotification).toHaveBeenCalledWith('league-a', SEASON)

    // Le même push, sans nom, à tous les membres de la ligue (suspense).
    expect(sendPushToUsers).toHaveBeenCalledTimes(1)
    expect(sendPushToUsers).toHaveBeenCalledWith(['lea', 'me'], {
      title: '🏁 Les Pole Sitters : la saison 2026 est bouclée !',
      body:  expect.any(String),
      url:   '/leagues/league-a',
    })

    // Ordre : claim → envoi → marqueur.
    const order = (mock: unknown) => vi.mocked(mock as () => void).mock.invocationCallOrder[0]
    expect(order(claimChampionNotification)).toBeLessThan(order(sendPushToUsers))
    expect(order(sendPushToUsers)).toBeLessThan(order(markSeasonClosed))
    expect(markSeasonClosed).toHaveBeenCalledWith(SEASON)
  })

  it('saison d’une seule manche → pas de manche précédente à comparer', async () => {
    vi.mocked(getSeasonGPs).mockResolvedValue([{ round: 1, scoringFinalizedAt: FINALIZED }])
    expect(await closeSeason(SEASON, { now: DAYTIME })).toMatchObject({ status: 'closed' })
    expect(fetchDriverStandings).toHaveBeenCalledTimes(1)
  })

  it('push déjà revendiqué (re-run, recalcul manuel) → pas de second envoi', async () => {
    vi.mocked(claimChampionNotification).mockResolvedValue(false)
    const outcome = await closeSeason(SEASON, { force: true, now: DAYTIME })
    expect(outcome).toMatchObject({ status: 'closed', championsAnnounced: 0 })
    expect(sendPushToUsers).not.toHaveBeenCalled()
  })

  it('force → recalcule même une saison clôturée, même la nuit', async () => {
    vi.mocked(isSeasonClosed).mockResolvedValue(true)
    expect(await closeSeason(SEASON, { force: true, now: NIGHT })).toMatchObject({ status: 'closed' })
    expect(isSeasonClosed).not.toHaveBeenCalled()
    expect(upsertSeasonScores).toHaveBeenCalled()
  })

  it('VAPID absent → points écrits, aucun claim brûlé', async () => {
    vi.mocked(isPushConfigured).mockReturnValue(false)
    expect(await closeSeason(SEASON, { now: DAYTIME })).toMatchObject({ status: 'closed', championsAnnounced: 0 })
    expect(getSeasonScoreRows).not.toHaveBeenCalled()
    expect(claimChampionNotification).not.toHaveBeenCalled()
    expect(markSeasonClosed).toHaveBeenCalled()
  })

  it('échec en cours de route → pas de marqueur, le run suivant reprend', async () => {
    vi.mocked(sendPushToUsers).mockRejectedValue(new Error('push down'))
    await expect(closeSeason(SEASON, { now: DAYTIME })).rejects.toThrow('push down')
    expect(markSeasonClosed).not.toHaveBeenCalled()
  })
})
