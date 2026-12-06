import 'server-only'
import { createClient } from '@/lib/supabase'
import { fetchAllPaged } from '@/lib/data/fetch-all-paged'
import { getSeasonPhaseForDisplay } from '@/lib/season/season-phase'
import type { PalmaresInput } from '@/lib/leagues/palmares'
import { REVEAL_TRIGGERS, isRevealTrigger, type RevealTrigger } from '@/lib/leagues/champion-reveal'

// Lecture du palmarès d'une ligue (#269) avec le client cookie : la RLS limite
// tout aux membres de la ligue. Une seule vague de requêtes parallèles ; les
// scores (une ligne par membre et par séance, toutes saisons) sont paginés.

export interface PalmaresData {
  leagueName: string
  input:      PalmaresInput
  /**
   * Déclencheurs de l'animation du champion déjà consommés pour la saison courante
   * (#270). Lecture cosmétique : en cas d'erreur, tout est réputé vu (l'animation
   * ne s'ouvre pas, la page s'affiche quand même).
   */
  seenRevealTriggers: Set<RevealTrigger>
  /** Champions de la saison courante enregistrés par la clôture (#269). */
  currentSeasonChampionsRecorded: boolean
}

export async function loadPalmaresData(
  leagueId:      string,
  currentSeason: number,
  userId:        string,
): Promise<PalmaresData | null> {
  const supabase = await createClient()

  const [leagueResult, membersResult, scores, totalsResult, gpsResult, revealResult, championsResult, seasonPhase] = await Promise.all([
    supabase.from('leagues').select('name').eq('id', leagueId).maybeSingle(),
    supabase
      .from('league_members')
      .select('season, user_id, is_admin, profiles!user_id ( pseudo, avatar_key, avatar_url )')
      .eq('league_id', leagueId)
      // Ordre stable : départage déterministe d'une égalité parfaite au classement.
      .order('user_id'),
    fetchAllPaged((from, to) =>
      supabase
        .from('scores')
        .select('id, user_id, season, final_score, exact_positions, sessions!session_id ( grands_prix!gp_id ( id, name, round, scoring_finalized_at ) )')
        .eq('league_id', leagueId)
        .order('id')
        .range(from, to),
    ),
    supabase
      .from('season_scores')
      .select('season, user_id, total, wdc_score, wdc_bonus')
      .eq('league_id', leagueId),
    supabase
      .from('grands_prix')
      .select('name, round, scoring_finalized_at')
      .eq('season', currentSeason)
      .eq('is_cancelled', false),
    // Seule la saison courante peut être célébrée (elle vient de se terminer).
    supabase
      .from('champion_reveal_views')
      .select('trigger')
      .eq('league_id', leagueId)
      .eq('user_id', userId)
      .eq('season', currentSeason),
    supabase
      .from('league_season_champions')
      .select('user_id')
      .eq('league_id', leagueId)
      .eq('season', currentSeason)
      .limit(1),
    getSeasonPhaseForDisplay(supabase, currentSeason),
  ])

  // Une erreur de lecture ne doit jamais passer pour une absence de données : une
  // saison terminée s'afficherait « en cours », ou la page en 404. Les lectures de
  // l'animation (#270) sont cosmétiques : en erreur, l'animation ne s'ouvre pas.
  for (const { error } of [leagueResult, membersResult, totalsResult, gpsResult]) {
    if (error) throw error
  }
  const revealReadFailed = revealResult.error !== null || championsResult.error !== null
  const league       = leagueResult.data
  const members      = membersResult.data
  const seasonTotals = totalsResult.data
  const currentGps   = gpsResult.data
  if (!league) return null

  return {
    leagueName: league.name,
    seenRevealTriggers: revealReadFailed
      ? new Set(REVEAL_TRIGGERS)
      : new Set((revealResult.data ?? []).map((row) => row.trigger).filter(isRevealTrigger)),
    currentSeasonChampionsRecorded: !revealReadFailed && (championsResult.data ?? []).length > 0,
    input: {
      currentSeason,
      currentSeasonOver: seasonPhase.currentClosed,
      members: (members ?? []).map((member) => ({
        season:   member.season,
        user_id:  member.user_id,
        is_admin: member.is_admin,
        profile: {
          pseudo:    member.profiles?.pseudo ?? '?',
          avatarKey: member.profiles?.avatar_key ?? null,
          avatarUrl: member.profiles?.avatar_url ?? null,
        },
      })),
      scores: scores.map((score) => {
        const gp = score.sessions?.grands_prix
        return {
          user_id:         score.user_id,
          season:          score.season,
          final_score:     score.final_score,
          exact_positions: score.exact_positions,
          gp: gp ? { id: gp.id, name: gp.name, round: gp.round, finalized: gp.scoring_finalized_at !== null } : null,
        }
      }),
      // `total` nullable en base (colonne calculée) : 0 tant qu'absent, comme la page ligue.
      seasonTotals: (seasonTotals ?? []).map((row) => ({
        user_id:  row.user_id,
        season:   row.season,
        total:    row.total ?? 0,
        wdcTotal: row.wdc_score + row.wdc_bonus,
      })),
      currentSeasonGps: (currentGps ?? []).map((gp) => ({
        name:      gp.name,
        round:     gp.round,
        finalized: gp.scoring_finalized_at !== null,
      })),
    },
  }
}
