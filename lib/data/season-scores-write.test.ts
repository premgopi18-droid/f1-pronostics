import { describe, it, expect, vi } from 'vitest'

// Client Supabase mocké : on vérifie la charge envoyée, pas la base.
const upsert = vi.fn(async () => ({ error: null }))
vi.mock('@/lib/supabase', () => ({
  createServiceClient: () => ({ from: () => ({ upsert }) }),
}))

import { upsertSeasonScores } from './scores'

describe('upsertSeasonScores', () => {
  it('n’envoie jamais `total`, colonne générée par la base (#282)', async () => {
    await upsertSeasonScores('league-1', 2026, [
      { userId: 'u1', wdcScore: 40, wdcBonus: 10, wccScore: 20, wccBonus: 5 },
    ])
    const [rows, options] = upsert.mock.calls[0] as unknown as [Record<string, unknown>[], { onConflict: string }]
    expect(rows).toHaveLength(1)
    expect(rows[0]).not.toHaveProperty('total')
    expect(rows[0]).toMatchObject({ user_id: 'u1', league_id: 'league-1', season: 2026, wdc_score: 40, wdc_bonus: 10, wcc_score: 20, wcc_bonus: 5 })
    expect(options).toEqual({ onConflict: 'user_id,league_id,season' })
  })
})
