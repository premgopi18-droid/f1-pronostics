import { createServiceClient } from '@/lib/supabase'
import { SCOREABLE_SESSION_TYPES } from '@/lib/scoring/types'
import { isGPReadyToFinalize } from '@/lib/scoring/finalization'
import type { ScoreKey, SessionScore, SessionType } from '@/lib/scoring/types'
import type { SeasonScoreEntry } from '@/lib/scoring/season-closure'
import type { Json } from '@/lib/database.types'

// ── Lecture ───────────────────────────────────────────────────────────────

// Map<ScoreKey, SessionScore> pour un GP entier — entrée de applyItemEffects
export async function getCurrentScoresForGP(
  gpId: string,
  leagueId: string,
): Promise<Map<ScoreKey, SessionScore>> {
  const supabase = createServiceClient()

  // 1. Sessions de ce GP
  const { data: sessions, error: sessionsError } = await supabase
    .from('sessions')
    .select('id, type')
    .eq('gp_id', gpId)

  if (sessionsError) throw sessionsError

  const sessionIds = (sessions ?? []).map((s) => s.id)
  const typeById   = new Map((sessions ?? []).map((s) => [s.id, s.type as SessionType]))

  if (sessionIds.length === 0) return new Map()

  // 2. Scores pour ces sessions
  const { data: rows, error } = await supabase
    .from('scores')
    .select('user_id, session_id, base_score, final_score, exact_positions, breakdown')
    .eq('league_id', leagueId)
    .in('session_id', sessionIds)

  if (error) throw error

  const result = new Map<ScoreKey, SessionScore>()
  for (const row of rows ?? []) {
    const sessionType = typeById.get(row.session_id)
    if (!sessionType) continue
    const key: ScoreKey = `${row.user_id}:${sessionType}`
    result.set(key, {
      baseScore:      row.base_score,
      finalScore:     row.final_score,
      exactPositions: row.exact_positions,
      // Frontière JSONB : `breakdown` est écrit par upsertBaseScores (BreakdownEntry[]),
      // le schéma DB ne connaît que Json — cast assumé au point de lecture.
      breakdown:      row.breakdown as unknown as SessionScore['breakdown'],
    })
  }
  return result
}

// Sessions dont les résultats sont confirmés mais pas encore scorées pour cette ligue.
// On exclut les sessions des GPs déjà finalisés globalement (scoring_finalized_at NOT NULL) :
// une ligue créée en cours de saison démarre proprement au GP suivant sans hériter de
// scores 0 pour tous les GPs passés. Le catch-up reste actif pour les sessions du GP
// en cours (scoring_finalized_at encore null — ex. quali scoré avant la course).
export async function getPendingSessionScores(
  leagueId: string,
  season:   number,
): Promise<{ id: string; gpId: string; season: number; type: SessionType; resultsRevisedAt: string | null }[]> {
  const supabase = createServiceClient()

  const [{ data: sessions, error: sessionsError }, { data: scored, error: scoredError }] =
    await Promise.all([
      supabase
        .from('sessions')
        .select('id, gp_id, season, type, results_revised_at, grands_prix!gp_id(scoring_finalized_at)')
        .eq('season', season)
        .in('type', SCOREABLE_SESSION_TYPES)
        .not('results_confirmed_at', 'is', null),
      supabase
        .from('scores')
        .select('session_id')
        .eq('league_id', leagueId),
    ])

  if (sessionsError) throw sessionsError
  if (scoredError)   throw scoredError

  const scoredIds = new Set((scored ?? []).map((r) => r.session_id))

  return (sessions ?? [])
    .filter((row) => {
      const gp = row.grands_prix
      return gp?.scoring_finalized_at == null && !scoredIds.has(row.id)
    })
    .map((row) => ({
      id:     row.id,
      gpId:   row.gp_id,
      season: row.season,
      type:   row.type as SessionType,
      // Lu AVANT le calcul : cf. discardScoresIfSessionRevised (#259).
      resultsRevisedAt: row.results_revised_at,
    }))
}

/**
 * Les crons de sync et de scoring ne se coordonnent pas (#259) : une révision
 * du classement (apply_session_revision) peut tomber entre la lecture des
 * résultats par le scoring et l'écriture de ses scores — calculés alors sur
 * l'ancien classement, ils resteraient définitivement (la sync ne voit plus de
 * différence, les scores existent). Après écriture, si l'horodatage de
 * révision a bougé depuis la lecture, les scores de la séance pour la ligue
 * sont jetés : le passage suivant les recalcule sur le bon classement.
 * Renvoie true si les scores ont été jetés.
 */
export async function discardScoresIfSessionRevised(
  sessionId:            string,
  leagueId:             string,
  resultsRevisedAtRead: string | null,
): Promise<boolean> {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('sessions')
    .select('results_revised_at')
    .eq('id', sessionId)
    .single()

  if (error) throw error
  if (data.results_revised_at === resultsRevisedAtRead) return false

  const { error: deleteError } = await supabase
    .from('scores')
    .delete()
    .eq('session_id', sessionId)
    .eq('league_id', leagueId)

  if (deleteError) throw deleteError
  return true
}

// GPs dont la course est scorée mais scoring_finalized_at est null
export async function getPendingItemResolutions(): Promise<
  { id: string; season: number; name: string }[]
> {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('grands_prix')
    .select('id, name, season, sessions!inner(id, type, starts_at, results_confirmed_at, scores(id))')
    .is('scoring_finalized_at', null)

  if (error) throw error

  const now = Date.now()
  return (data ?? []).filter((gp) => {
    const sessions = gp.sessions as {
      id: string; type: string; starts_at: string; results_confirmed_at: string | null; scores: { id: string }[]
    }[]
    // GP éligible si la race a des résultats confirmés, au moins 1 score
    // existant, ET le délai de finalisation écoulé (#259 — laisse passer les
    // décisions des commissaires d'après-course, cf. lib/scoring/finalization.ts).
    const race = sessions.find((s) => s.type === 'race')
    return race?.results_confirmed_at != null
      && race.scores.length > 0
      && isGPReadyToFinalize(race.starts_at, race.results_confirmed_at, now)
  }).map((gp) => ({ id: gp.id, name: gp.name, season: gp.season }))
}

// ── Écriture ──────────────────────────────────────────────────────────────

// Phase 1 — insère les scores de base après chaque session
export async function upsertBaseScores(
  sessionId: string,
  leagueId:  string,
  season:    number,
  userScores: { userId: string; score: SessionScore }[],
): Promise<void> {
  const supabase = createServiceClient()
  const now = new Date().toISOString()

  const rows = userScores.map(({ userId, score }) => ({
    user_id:         userId,
    league_id:       leagueId,
    session_id:      sessionId,
    season,
    base_score:      score.baseScore,
    final_score:     score.finalScore,
    exact_positions: score.exactPositions,
    // Frontière JSONB : BreakdownEntry[] est sérialisable mais sans index
    // signature — cast assumé vers Json (colonne `breakdown`).
    breakdown:       score.breakdown as unknown as Json,
    computed_at:     now,
  }))

  const { error } = await supabase
    .from('scores')
    .upsert(rows, { onConflict: 'user_id,league_id,session_id' })

  if (error) throw error
}

// Phase 2 — met à jour final_score après résolution des items
export async function updateFinalScores(
  gpId:     string,
  leagueId: string,
  scores:   Map<ScoreKey, SessionScore>,
): Promise<void> {
  const supabase = createServiceClient()

  // Résolution sessionType → sessionId pour ce GP
  const { data: sessions, error: sessionsError } = await supabase
    .from('sessions')
    .select('id, type')
    .eq('gp_id', gpId)

  if (sessionsError) throw sessionsError
  const idByType = new Map((sessions ?? []).map((s) => [s.type, s.id]))

  // N UPDATE en parallèle (1 par (user, session)) — valeurs distinctes par ligne,
  // sur des lignes déjà créées en Phase 1. Volume faible (~membres × sessions par
  // GP), exécuté par le cron : un upsert groupé devrait réémettre toutes les
  // colonnes NOT NULL, on garde donc l'UPDATE ciblé. Cf. discussion PR #1.
  await Promise.all(
    Array.from(scores.entries()).map(async ([key, score]) => {
      const [userId, sessionType] = key.split(':')
      const sessionId = idByType.get(sessionType)
      if (!sessionId) return

      const { error } = await supabase
        .from('scores')
        .update({ final_score: score.finalScore, computed_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('league_id', leagueId)
        .eq('session_id', sessionId)
      if (error) throw error
    }),
  )
}

export async function upsertSeasonScores(
  leagueId: string,
  season:   number,
  rows:     SeasonScoreEntry[],
): Promise<void> {
  const supabase = createServiceClient()
  const now = new Date().toISOString()

  const { error } = await supabase
    .from('season_scores')
    .upsert(
      rows.map((r) => ({
        user_id:     r.userId,
        league_id:   leagueId,
        season,
        wdc_score:   r.wdcScore,
        wdc_bonus:   r.wdcBonus,
        wcc_score:   r.wccScore,
        wcc_bonus:   r.wccBonus,
        // Pas de `total` : colonne GENERATED ALWAYS (somme des quatre ci-dessus) —
        // Postgres refuse toute valeur explicite (#282), même si les types l'autorisent.
        computed_at: now,
      })),
      { onConflict: 'user_id,league_id,season' },
    )

  if (error) throw error
}

export async function markGPFinalized(gpId: string): Promise<void> {
  const supabase = createServiceClient()
  const { error } = await supabase
    .from('grands_prix')
    .update({ scoring_finalized_at: new Date().toISOString() })
    .eq('id', gpId)

  if (error) throw error
}
