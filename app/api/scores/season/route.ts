import 'server-only'
import { getCurrentSeason, isCronAuthorized } from '@/lib/api/cron'
import { closeSeason, type SeasonClosureOutcome } from '@/lib/season/close-season'

// Recalcul MANUEL de la fin de saison (WDC/WCC + push champion). Le cron de scoring
// le fait tout seul une fois tous les GP finalisés (#268) : cette route sert à
// forcer un recalcul, par exemple après une correction des classements officiels.
// Le push champion n'est jamais renvoyé (dédup par ligue et par saison).
// `?season=YYYY` cible une saison passée (ex. correction FIA en janvier).
const HTTP_STATUS: Record<SeasonClosureOutcome['status'], number> = {
  'closed':                200,
  'already-closed':        200, // jamais renvoyé ici (force), gardé pour l'exhaustivité
  'quiet-hours':           200, // idem
  'no-calendar':           404,
  'gps-pending':           409, // un GP n'est pas encore finalisé : classement de ligue pas définitif
  'standings-unavailable': 503,
  'standings-stale':       503, // Jolpica n'a pas encore intégré la dernière course
}

// Accepte GET (crons Vercel) et POST (cron-job.org, curl manuel).
async function handler(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const seasonParam = new URL(request.url).searchParams.get('season')
  const season = seasonParam && /^\d{4}$/.test(seasonParam) ? Number(seasonParam) : getCurrentSeason()

  try {
    const outcome = await closeSeason(season, { force: true })
    return Response.json({ season, ...outcome }, { status: HTTP_STATUS[outcome.status] })
  } catch (error) {
    console.error('[api/scores/season]', error)
    return Response.json({ error: 'Internal error' }, { status: 500 })
  }
}

export const GET  = handler
export const POST = handler
