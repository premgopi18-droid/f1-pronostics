'use server'

import { createClient } from '@/lib/supabase'
import { recordChampionRevealView } from '@/lib/data/champion-reveal'
import { isRevealTrigger } from '@/lib/leagues/champion-reveal'
import { revalidateAfterMutation } from '@/lib/actions/revalidate'
import type { ActionErrorCode } from '@/lib/actions/errors'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * L'animation du champion vient d'être vue par ce déclencheur (#270) : elle ne se
 * rejouera plus par ce chemin pour cette saison, et la pastille « Nouveau » de la
 * carte Palmarès s'éteint (déclencheur « palmares »).
 *
 * Server Action = endpoint POST public : tout est revérifié ici (entrées, session,
 * appartenance à la ligue pour cette saison, saison terminée avec un champion).
 */
export async function markChampionRevealSeen(
  leagueId: string,
  season:   number,
  trigger:  string,
): Promise<{ error?: ActionErrorCode }> {
  if (!UUID_PATTERN.test(leagueId) || !Number.isInteger(season) || !isRevealTrigger(trigger)) {
    return { error: 'invalidRequest' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'notAuthenticated' }

  // Lectures RLS : la ligne de membre est la sienne, les champions sont lisibles par les membres.
  const [{ data: membership }, { data: champions }] = await Promise.all([
    supabase
      .from('league_members')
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
  if (!membership) return { error: 'notLeagueMember' }
  if (!champions || champions.length === 0) return { error: 'invalidRequest' }

  try {
    await recordChampionRevealView(user.id, leagueId, season, trigger)
  } catch (error) {
    console.error('markChampionRevealSeen', error)
    return { error: 'serverError' }
  }

  revalidateAfterMutation()
  return {}
}
