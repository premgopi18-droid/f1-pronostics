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

/**
 * Variante tolérante pour l'affichage (accueil, listes, page ligue) : une lecture en
 * échec (ex. code déployé avant la migration qui ouvre `season_closures`) est loguée
 * et traitée comme « saison en cours » — l'affichage d'avant l'intersaison — au lieu
 * de faire planter la page. L'adhésion, elle, garde la version stricte : une
 * inscription dans la mauvaise saison ne se rattrape pas.
 */
export async function getSeasonPhaseForDisplay(
  supabase:      SupabaseClient<Database>,
  currentSeason: number,
): Promise<SeasonPhase> {
  try {
    return await getSeasonPhase(supabase, currentSeason)
  } catch (error) {
    console.error('[season-phase] lecture de season_closures en échec, affichage « saison en cours »', error)
    return { currentSeason, currentClosed: false }
  }
}
