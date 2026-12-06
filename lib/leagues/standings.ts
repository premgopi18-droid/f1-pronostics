export type ProfileSummary = { pseudo: string; avatarKey: string | null; avatarUrl: string | null }

export type Standing = {
  user_id:  string
  is_admin: boolean
  profile:  ProfileSummary
  total:    number
  exact:    number
}

export type MemberRow = {
  user_id:  string
  is_admin: boolean
  profile:  ProfileSummary
}

export type ScoreRow = {
  user_id:         string
  final_score:     number
  exact_positions: number
}

export type SeasonScoreRow = {
  user_id: string
  total:   number
}

/**
 * Agrège les points par utilisateur : total = SUM(scores.final_score) + season_scores.total,
 * et somme des positions exactes (départage). Source unique de la formule de classement —
 * réutilisée par `buildStandings` et par les calculs de rang/points de la liste des ligues.
 */
export function aggregateTotals(
  scoreRows:  ScoreRow[],
  seasonRows: SeasonScoreRow[],
): { totalByUser: Map<string, number>; exactByUser: Map<string, number> } {
  const totalByUser = new Map<string, number>()
  const exactByUser = new Map<string, number>()

  for (const row of scoreRows) {
    totalByUser.set(row.user_id, (totalByUser.get(row.user_id) ?? 0) + (row.final_score ?? 0))
    exactByUser.set(row.user_id, (exactByUser.get(row.user_id) ?? 0) + (row.exact_positions ?? 0))
  }
  for (const row of seasonRows) {
    totalByUser.set(row.user_id, (totalByUser.get(row.user_id) ?? 0) + (row.total ?? 0))
  }

  return { totalByUser, exactByUser }
}

/**
 * Ordre du classement : points décroissants, puis positions exactes décroissantes
 * (départage, product-specs §Départage). 0 = égalité parfaite.
 */
export function compareStandings(
  a: Pick<Standing, 'total' | 'exact'>,
  b: Pick<Standing, 'total' | 'exact'>,
): number {
  if (b.total !== a.total) return b.total - a.total
  return b.exact - a.exact
}

/**
 * Place « sportive » de chaque ligne d'un classement trié (`compareStandings`) :
 * une égalité parfaite (mêmes points et mêmes positions exactes) partage la même
 * place, et la suivante saute d'autant (1, 2, 2, 4).
 */
export function sportingPositions(standings: readonly Pick<Standing, 'total' | 'exact'>[]): number[] {
  return standings.map((standing, index) => {
    // Sans aucun point (ligue neuve, membre inactif), il n'y a pas d'égalité à
    // partager : l'ordre du classement s'applique (sinon tout le monde serait 1er).
    if (standing.total <= 0) return index + 1
    let firstTied = index
    while (firstTied > 0 && compareStandings(standings[firstTied - 1], standing) === 0) firstTied--
    return firstTied + 1
  })
}

export function buildStandings(
  members:    MemberRow[],
  scoreRows:  ScoreRow[],
  seasonRows: SeasonScoreRow[],
): Standing[] {
  const { totalByUser, exactByUser } = aggregateTotals(scoreRows, seasonRows)

  return members
    .map((m) => ({
      user_id:  m.user_id,
      is_admin: m.is_admin,
      profile:  m.profile,
      total:    totalByUser.get(m.user_id) ?? 0,
      exact:    exactByUser.get(m.user_id) ?? 0,
    }))
    .sort(compareStandings)
}
