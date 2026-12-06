import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import type { SeasonPhase } from '@/lib/leagues/intersaison'

/**
 * Phase de la saison courante (#272) : clôturée ou non. Prend le client en
 * paramètre : les pages passent le client cookie (`season_closures` est lisible
 * par les connectés), lib/data et les crons le client service.
 */
export async function getSeasonPhase(
  supabase:      SupabaseClient<Database>,
  currentSeason: number,
): Promise<SeasonPhase> {
  const { data, error } = await supabase
    .from('season_closures')
    .select('season')
    .eq('season', currentSeason)
    .maybeSingle()
  if (error) throw error
  return { currentSeason, currentClosed: data !== null }
}
