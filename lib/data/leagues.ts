import { createServiceClient } from '@/lib/supabase'
import { ITEM_USES_PER_SEASON } from '@/lib/scoring/constants'
import { leagueJoinStatus, type LeaguePreviewStatus } from '@/lib/leagues/join-status'
import {
  joinTargetSeason,
  seatsTaken,
  visibleMembershipSeasons,
  type SeasonPhase,
} from '@/lib/leagues/intersaison'
import { getSeasonPhase } from '@/lib/season/season-phase'

export type JoinLeagueErrorCode = 'league_not_found' | 'closed' | 'already_member' | 'full' | 'generic'

export class LeagueDataError extends Error {
  constructor(public readonly code: JoinLeagueErrorCode) {
    super(code)
    this.name = 'LeagueDataError'
  }
}

// ── Lecture (cron) ────────────────────────────────────────────────────────

export async function getActiveLeagues(season: number): Promise<string[]> {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('league_members')
    .select('league_id')
    .eq('season', season)

  if (error) throw error
  return [...new Set((data ?? []).map((row) => row.league_id))]
}

export async function getLeagueMembers(
  leagueId: string,
  season:   number,
): Promise<string[]> {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('league_members')
    .select('user_id')
    .eq('league_id', leagueId)
    .eq('season', season)

  if (error) throw error
  return (data ?? []).map((row) => row.user_id)
}

// ── Écriture (actions utilisateur) ───────────────────────────────────────

// Distribue l'inventaire d'items de début de saison à un joueur qui rejoint une ligue.
// Idempotent (upsert) — peut être rappelé sans risque si la transaction reprend.
async function initUserItems(
  userId:   string,
  leagueId: string,
  season:   number,
): Promise<void> {
  const supabase = createServiceClient()
  const rows = Object.entries(ITEM_USES_PER_SEASON).map(([itemType, uses]) => ({
    user_id:        userId,
    league_id:      leagueId,
    season,
    item_type:      itemType,
    uses_remaining: uses,
  }))
  const { error } = await supabase
    .from('user_items')
    .upsert(rows, { onConflict: 'user_id,league_id,season,item_type' })
  if (error) throw error
}

export async function createLeague(
  userId:     string,
  name:       string,
  maxMembers: number,
  season:     number,
): Promise<{ leagueId: string; inviteCode: string }> {
  const supabase = createServiceClient()

  // Inventaire d'items du créateur — passé à la fonction transactionnelle pour
  // garder ITEM_USES_PER_SEASON comme source unique (pas de duplication en SQL).
  const items = Object.entries(ITEM_USES_PER_SEASON).map(([itemType, uses]) => ({
    item_type:      itemType,
    uses_remaining: uses,
  }))

  // RPC transactionnelle (cf. supabase/migrations/..._create_league_function.sql) :
  // ligue + admin + items dans une seule transaction, code d'invitation généré
  // côté Postgres avec retry sur collision UNIQUE. Évite toute ligue orpheline.
  const { data, error } = await supabase
    .rpc('create_league', {
      p_name:        name,
      p_max_members: maxMembers,
      p_user_id:     userId,
      p_season:      season,
      p_items:       items,
    })
    .single()

  if (error) throw error
  const row = data as { league_id: string; invite_code: string }
  return { leagueId: row.league_id, inviteCode: row.invite_code }
}

export type LeaguePreview =
  | { status: 'not_found' }
  | {
      status: LeaguePreviewStatus
      id: string
      name: string
      memberCount: number
      maxMembers: number
      adminPseudo: string | null
      season: number
      /** Intersaison (#272) : la saison courante est terminée, on rejoint la suivante. */
      joinsNextSeason: boolean
    }

/**
 * Aperçu d'une ligue depuis son code d'invitation, SANS rejoindre — pour la landing
 * d'invitation. Service client (l'invité n'est pas encore membre → hors RLS).
 *
 * Les erreurs Supabase remontent (cf. convention du data layer) : on distingue
 * « code introuvable » (data null → not_found) d'un échec de requête (throw).
 */
/**
 * Membres qui occupent une place pour la saison cible (#272). Hors intersaison :
 * les membres de la saison courante. En intersaison (cible N+1) : les membres de N,
 * qui seront reconduits au 1er janvier, et les nouveaux venus déjà inscrits en N+1,
 * chacun une seule fois. Lit aussi l'appartenance de l'utilisateur à l'une de ces saisons.
 */
async function loadSeatHolders(leagueId: string, phase: SeasonPhase) {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('league_members')
    .select('user_id, season, is_admin, profiles!user_id ( pseudo )')
    .eq('league_id', leagueId)
    .in('season', visibleMembershipSeasons(phase))
  if (error) throw error
  return data ?? []
}

export async function getLeagueByCode(
  inviteCode: string,
  currentSeason: number,
  userId?: string,
): Promise<LeaguePreview> {
  const supabase = createServiceClient()

  const [{ data: league, error: leagueError }, phase] = await Promise.all([
    supabase
      .from('leagues')
      .select('id, name, invite_open, max_members')
      .eq('invite_code', inviteCode)
      .maybeSingle(),
    getSeasonPhase(supabase, currentSeason),
  ])

  if (leagueError) throw leagueError
  if (!league) return { status: 'not_found' }

  const holders = await loadSeatHolders(league.id, phase)
  const memberCount = seatsTaken(holders.map((holder) => holder.user_id))
  // Admin de la saison courante : la ligue telle qu'on la connaît aujourd'hui.
  const admin = holders.find((holder) => holder.is_admin && holder.season === currentSeason)
    ?? holders.find((holder) => holder.is_admin)
  // Déjà membre de la saison courante ou déjà inscrit pour la suivante.
  const isMember = userId !== undefined && holders.some((holder) => holder.user_id === userId)

  return {
    id: league.id,
    status: isMember
      ? 'already_member'
      : leagueJoinStatus(league.invite_open, memberCount, league.max_members),
    name: league.name,
    memberCount,
    maxMembers: league.max_members,
    adminPseudo: admin?.profiles?.pseudo ?? null,
    // Saison rejointe : N+1 après la clôture de N (#272).
    season: joinTargetSeason(phase),
    joinsNextSeason: phase.currentClosed,
  }
}

/**
 * Rejoint une ligue par son code. Après la clôture de la saison courante (#272),
 * l'inscription se fait en N+1 : le joueur n'apparaît jamais dans la saison terminée.
 * Retourne la saison rejointe.
 */
export async function joinLeagueByCode(
  userId:        string,
  inviteCode:    string,
  currentSeason: number,
): Promise<{ leagueId: string; season: number }> {
  const supabase = createServiceClient()

  const [{ data: league, error: leagueError }, phase] = await Promise.all([
    supabase
      .from('leagues')
      .select('id, invite_open, max_members')
      .eq('invite_code', inviteCode)
      .single(),
    getSeasonPhase(supabase, currentSeason),
  ])

  if (leagueError || !league) throw new LeagueDataError('league_not_found')
  if (!league.invite_open)    throw new LeagueDataError('closed')

  const season = joinTargetSeason(phase)
  const holders = await loadSeatHolders(league.id, phase)
  // Déjà membre de la saison courante ou déjà inscrit pour la suivante.
  if (holders.some((holder) => holder.user_id === userId)) throw new LeagueDataError('already_member')
  // En intersaison, le trigger `enforce_max_members` ne compte que les inscrits en
  // N+1 : les membres de N, reconduits au 1er janvier, doivent compter aussi.
  if (seatsTaken(holders.map((holder) => holder.user_id)) >= league.max_members) {
    throw new LeagueDataError('full')
  }

  const { error: memberError } = await supabase
    .from('league_members')
    .insert({ league_id: league.id, user_id: userId, season, is_admin: false })

  if (memberError) {
    console.error('joinLeagueByCode — insert league_members échoué', memberError)
    // 23505 : course avec le check `existing` ci-dessus → déjà membre.
    if (memberError.code === '23505') throw new LeagueDataError('already_member')
    // P0001 : le trigger `enforce_max_members` (seul `raise` sur INSERT) → ligue pleine.
    if (memberError.code === 'P0001') throw new LeagueDataError('full')
    throw new LeagueDataError('generic')
  }

  await initUserItems(userId, league.id, season)

  return { leagueId: league.id, season }
}
