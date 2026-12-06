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
  /**
   * Carte dorée + « Nouveau » : la saison courante vient de se terminer et
   * l'animation du champion n'a pas encore été vue en entrant par l'app (#270).
   */
  isNew: boolean
}

export function summarizePalmaresEntry(
  rows:          readonly SeasonChampionRow[],
  currentSeason: number,
  /** Animation du champion à découvrir en entrant par l'app : saison jouée, pas encore vue (#270). */
  revealPendingFromApp: boolean,
): PalmaresEntrySummary {
  const seasons = [...new Set(rows.map((row) => row.season))].sort((a, b) => b - a)
  const latestSeason = seasons[0]
  if (latestSeason === undefined) return { closedSeasons: 0, latest: null, isNew: false }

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
    isNew: latestSeason === currentSeason && revealPendingFromApp,
  }
}
