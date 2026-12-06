import { describe, it, expect } from 'vitest'
import {
  buildNextSeasonHolders,
  joinBlocker,
  joinTargetSeason,
  leagueSeasonForViewer,
  pickVisibleMemberships,
  seatsTaken,
  visibleMembershipSeasons,
} from './intersaison'

const running  = { currentSeason: 2026, currentClosed: false }
const interval = { currentSeason: 2026, currentClosed: true }

describe('joinTargetSeason', () => {
  it('saison en cours → on rejoint la saison courante', () => {
    expect(joinTargetSeason(running)).toBe(2026)
  })
  it('après la clôture → toujours la saison suivante, jamais la saison terminée', () => {
    expect(joinTargetSeason(interval)).toBe(2027)
  })
})

describe('visibleMembershipSeasons', () => {
  it('saison en cours → seulement la saison courante', () => {
    expect(visibleMembershipSeasons(running)).toEqual([2026])
  })
  it('intersaison → la saison terminée et la suivante (nouveaux venus)', () => {
    expect(visibleMembershipSeasons(interval)).toEqual([2026, 2027])
  })
})

describe('leagueSeasonForViewer', () => {
  it('membre de la saison courante → page habituelle, même s’il est déjà inscrit pour la suivante', () => {
    expect(leagueSeasonForViewer(new Set([2026, 2027]), interval)).toEqual({ kind: 'current', season: 2026 })
  })
  it('nouveau venu inscrit seulement en N+1 pendant l’intersaison → ligue en préparation', () => {
    expect(leagueSeasonForViewer(new Set([2027]), interval))
      .toEqual({ kind: 'preparing', season: 2027, previousSeason: 2026 })
  })
  it('inscrit seulement en N+1 hors intersaison (incohérent) → pas d’accès', () => {
    expect(leagueSeasonForViewer(new Set([2027]), running)).toBeNull()
  })
  it('ancien membre d’une saison passée seulement → pas de page courante', () => {
    expect(leagueSeasonForViewer(new Set([2025]), interval)).toBeNull()
  })
})

describe('pickVisibleMemberships', () => {
  const row = (league: string, season: number) => ({ league_id: league, season })

  it('une adhésion par ligue, la saison courante en priorité', () => {
    expect(pickVisibleMemberships([row('a', 2027), row('a', 2026), row('b', 2027)], interval)).toEqual([
      { league_id: 'a', season: 2026, preparing: false },
      { league_id: 'b', season: 2027, preparing: true },
    ])
  })

  it('hors intersaison, une adhésion à la saison suivante n’apparaît pas', () => {
    expect(pickVisibleMemberships([row('a', 2026), row('b', 2027)], running))
      .toEqual([{ league_id: 'a', season: 2026, preparing: false }])
  })

  it('adhésions d’anciennes saisons ignorées', () => {
    expect(pickVisibleMemberships([row('old', 2025)], interval)).toEqual([])
  })
})

describe('buildNextSeasonHolders', () => {
  const member = (userId: string) => ({ user_id: userId, profile: { pseudo: userId, avatarKey: null, avatarUrl: null } })

  it('membres reconduits puis nouveaux venus, chacun une fois', () => {
    const holders = buildNextSeasonHolders([member('lea'), member('me')], [member('me'), member('max')])
    expect(holders.map(({ userId, isNew }) => [userId, isNew])).toEqual([['lea', false], ['me', false], ['max', true]])
  })

  it('aucun nouveau venu → seulement les membres reconduits', () => {
    expect(buildNextSeasonHolders([member('lea')], []).map((holder) => holder.isNew)).toEqual([false])
  })
})

describe('seatsTaken', () => {
  it('un joueur inscrit en N et en N+1 ne compte qu’une place', () => {
    expect(seatsTaken(['lea', 'me', 'romain', 'me', 'max'])).toBe(4)
  })
  it('aucun membre → 0', () => {
    expect(seatsTaken([])).toBe(0)
  })
})

describe('joinBlocker', () => {
  it('membre de la saison courante (ou déjà inscrit pour la suivante) → déjà membre', () => {
    expect(joinBlocker(['lea', 'me'], 'me', 20)).toBe('already_member')
  })
  it('intersaison : membres de N + nouveaux venus remplissent la ligue → pleine', () => {
    expect(joinBlocker(['lea', 'me', 'romain', 'max'], 'zoe', 4)).toBe('full')
  })
  it('un joueur présent en N et en N+1 ne prend qu’une place', () => {
    expect(joinBlocker(['lea', 'me', 'me'], 'zoe', 3)).toBeNull()
  })
  it('place libre → peut rejoindre', () => {
    expect(joinBlocker(['lea'], 'zoe', 20)).toBeNull()
  })
})
