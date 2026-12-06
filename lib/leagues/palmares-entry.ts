// Carte « Palmarès » de la page ligue (#269) — logique pure. Lit les champions
// mémorisés à la clôture de chaque saison (`league_season_champions`) : la carte
// n'a jamais besoin de recalculer les classements.

export interface SeasonChampionRow {
  season:  number
  user_id: string
  pseudo:  string
}

export interface PalmaresEntrySummary {
  /** Nombre de saisons terminées avec au moins un champion. */
  closedSeasons: number
  /** Dernière saison terminée et son ou ses champions, null s'il n'y en a aucune. */
  latest: {
    season:          number
    championPseudos: string[]
    /** Titres du champion en titre, toutes saisons confondues ; null si titre partagé. */
    titles:          number | null
  } | null
  /** La dernière saison terminée est la saison courante : la fin de saison vient d'avoir lieu. */
  justEnded: boolean
}

export function summarizePalmaresEntry(
  rows:          readonly SeasonChampionRow[],
  currentSeason: number,
): PalmaresEntrySummary {
  const seasons = [...new Set(rows.map((row) => row.season))].sort((a, b) => b - a)
  const latestSeason = seasons[0]
  if (latestSeason === undefined) return { closedSeasons: 0, latest: null, justEnded: false }

  const champions = rows.filter((row) => row.season === latestSeason)
  const titles = champions.length === 1
    ? rows.filter((row) => row.user_id === champions[0].user_id).length
    : null

  return {
    closedSeasons: seasons.length,
    latest: {
      season:          latestSeason,
      championPseudos: champions.map((champion) => champion.pseudo).sort((a, b) => a.localeCompare(b)),
      titles,
    },
    justEnded: latestSeason === currentSeason,
  }
}
