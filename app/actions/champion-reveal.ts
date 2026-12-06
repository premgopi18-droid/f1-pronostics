'use server'

import { createClient } from '@/lib/supabase'
import { recordChampionRevealView } from '@/lib/data/champion-reveal'
import { isRevealEligible, isValidRevealRequest, type RevealTrigger } from '@/lib/leagues/champion-reveal'
import { revalidatePath } from 'next/cache'
import type { ActionErrorCode } from '@/lib/actions/errors'

/**
 * L'animation du champion vient d'être vue par ce déclencheur (#270) : elle ne se
 * rejouera plus par ce chemin pour cette saison, et la pastille « Nouveau » de la
 * carte Palmarès s'éteint (déclencheur « palmares »).
 *
 * Server Action = endpoint POST public : tout est revérifié ici, avec la même règle
 * que la page (`isRevealEligible`) : session, saison terminée avec ses champions
 * enregistrés, et spectateur ayant joué la saison (points de fin de saison).
 */
export async function markChampionRevealSeen(
  leagueId: string,
  season:   number,
  trigger:  string,
): Promise<{ error?: ActionErrorCode }> {
  if (!isValidRevealRequest(leagueId, season, trigger)) return { error: 'invalidRequest' }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'notAuthenticated' }

  // Lectures RLS : ses propres points de fin de saison et les champions de la ligue
  // ne sont visibles que d'un membre de la ligue.
  const [{ data: seasonTotal }, { data: champions }] = await Promise.all([
    supabase
      .from('season_scores')
      .select('user_id')
      .eq('league_id', leagueId)
      .eq('user_id', user.id)
      .eq('season', season)
      .maybeSingle(),
    supabase
      .from('league_season_champions')
      .select('user_id')
      .eq('league_id', leagueId)
      .eq('season', season)
      .limit(1),
  ])
  const eligible = isRevealEligible({
    season,
    championsRecorded:    (champions ?? []).length > 0,
    viewerHasSeasonTotal: seasonTotal !== null,
  })
  if (!eligible) return { error: 'notLeagueMember' }

  try {
    await recordChampionRevealView(user.id, leagueId, season, trigger as RevealTrigger)
  } catch (error) {
    console.error('markChampionRevealSeen', error)
    return { error: 'serverError' }
  }

  // Revalidation CIBLÉE de la page ligue (pastille « Nouveau » de la carte Palmarès),
  // et non `revalidateAfterMutation()` : celle-ci rechargerait aussitôt le palmarès
  // affiché (scores paginés de toutes les saisons) pour rien (#275). Seule la page
  // ligue dépend du « déjà vu ».
  revalidatePath(`/leagues/${leagueId}`)
  return {}
}
