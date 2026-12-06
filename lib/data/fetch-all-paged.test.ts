import { describe, it, expect, vi } from 'vitest'
import { FETCH_PAGE_SIZE, fetchAllPaged } from './fetch-all-paged'

const rowsFrom = (from: number, count: number) => Array.from({ length: count }, (_, index) => from + index)

describe('fetchAllPaged', () => {
  it('enchaîne les pages pleines jusqu’à une page incomplète', async () => {
    const total = FETCH_PAGE_SIZE * 2 + 5
    const page = vi.fn(async (from: number, to: number) => ({
      data:  rowsFrom(from, Math.max(0, Math.min(to + 1, total) - from)),
      error: null,
    }))

    const rows = await fetchAllPaged(page)

    expect(rows).toHaveLength(total)
    expect(rows.at(-1)).toBe(total - 1)
    expect(page).toHaveBeenCalledTimes(3)
    expect(page).toHaveBeenNthCalledWith(2, FETCH_PAGE_SIZE, FETCH_PAGE_SIZE * 2 - 1)
  })

  it('total multiple de la taille de page → une requête vide pour conclure', async () => {
    const page = vi.fn(async (from: number) => ({
      data:  from === 0 ? rowsFrom(0, FETCH_PAGE_SIZE) : [],
      error: null,
    }))

    expect(await fetchAllPaged(page)).toHaveLength(FETCH_PAGE_SIZE)
    expect(page).toHaveBeenCalledTimes(2)
  })

  it('aucune ligne → tableau vide en une requête', async () => {
    const page = vi.fn(async () => ({ data: null, error: null }))
    expect(await fetchAllPaged(page)).toEqual([])
    expect(page).toHaveBeenCalledTimes(1)
  })

  it('erreur sur une page suivante → lève, jamais de lecture partielle', async () => {
    const failure = new Error('timeout')
    const page = vi.fn(async (from: number) =>
      from === 0 ? { data: rowsFrom(0, FETCH_PAGE_SIZE), error: null } : { data: null, error: failure },
    )
    await expect(fetchAllPaged(page)).rejects.toBe(failure)
  })
})
