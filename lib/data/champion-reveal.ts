import { createServiceClient } from '@/lib/supabase'
import type { RevealTrigger } from '@/lib/leagues/champion-reveal'

/**
 * Mémorise qu'un membre a vu l'animation du champion par ce déclencheur (#270).
 * Idempotent : revoir la page ou rejouer l'appel ne crée pas de doublon. Appelée
 * par la Server Action après contrôle de l'utilisateur et de son appartenance.
 */
export async function recordChampionRevealView(
  userId:   string,
  leagueId: string,
  season:   number,
  trigger:  RevealTrigger,
): Promise<void> {
  const supabase = createServiceClient()
  const { error } = await supabase
    .from('champion_reveal_views')
    .upsert(
      { user_id: userId, league_id: leagueId, season, trigger },
      { onConflict: 'user_id,league_id,season,trigger', ignoreDuplicates: true },
    )
  if (error) throw error
}
