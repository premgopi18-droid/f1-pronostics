import 'server-only'
import webpush from 'web-push'
import { createServiceClient } from '@/lib/supabase'
import { fetchAllPaged } from '@/lib/data/fetch-all-paged'

export interface PushPayload {
  title: string
  body:  string
  url:   string
}

// Init paresseuse des clés VAPID : `setVapidDetails` lève si une clé manque, donc
// on ne l'appelle jamais à l'import (sinon les route handlers qui importent ce
// module crashent quand VAPID n'est pas configuré). Renvoie false si non configuré.
let vapidConfigured = false

function configureVapid(): boolean {
  if (vapidConfigured) return true
  const { VAPID_SUBJECT, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env
  if (!VAPID_SUBJECT || !NEXT_PUBLIC_VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return false
  webpush.setVapidDetails(VAPID_SUBJECT, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
  vapidConfigured = true
  return true
}

// True si les clés VAPID sont présentes (configure web-push au passage si besoin).
// À tester avant de "claim"/marquer une notification : évite de brûler le flag de
// dédup quand aucun push ne pourra partir (VAPID absent ou en panne).
export function isPushConfigured(): boolean {
  return configureVapid()
}

async function deliverToSubs(
  subs: { endpoint: string; p256dh: string; auth_key: string }[],
  payload: PushPayload,
): Promise<void> {
  if (subs.length === 0) return
  const supabase = createServiceClient()
  const body = JSON.stringify(payload)

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
          body,
        )
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'statusCode' in err && (err as { statusCode: number }).statusCode === 410) {
          await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
        }
      }
    }),
  )
}

// Les envois de masse (broadcast, imminence, annonces) lisent les abonnés par pages
// (`fetchAllPaged`) : au-delà du plafond PostgREST, ils seraient SILENCIEUSEMENT
// ignorés.
//
// Les `send*` restent NON BLOQUANTS (`bestEffort`) : une lecture d'abonnés en échec est
// loguée et la notif n'est pas envoyée, mais l'appelant (crons de sync et de scoring)
// continue. Un push raté ne doit pas stopper le scoring ni la révision des classements.
// Seul `prepareGroupPush` lève, pour les notifs à usage unique (#268).
async function bestEffort(label: string, send: () => Promise<void>): Promise<void> {
  try {
    await send()
  } catch (error) {
    console.error(`[push] ${label} : lecture des abonnés en échec, notification non envoyée`, error)
  }
}

// Taille de lot du filtre `.in('user_id', …)` : borne la longueur de l'URL PostgREST
// quand la liste d'utilisateurs opt-in devient grande (nécessaire dès qu'on pagine
// les profils au-delà d'une page).
const USER_ID_BATCH_SIZE = 300

type RawRow = Record<string, unknown>

function toSubscriptionRows(rows: RawRow[]): { endpoint: string; p256dh: string; auth_key: string }[] {
  return rows.map((s) => ({
    endpoint: s.endpoint as string,
    p256dh:   s.p256dh   as string,
    auth_key: s.auth_key as string,
  }))
}

// Récupère tous les abonnements d'un ensemble d'utilisateurs, par lots (`.in`) et par
// pages, pour ne rien tronquer même à grande échelle.
async function fetchSubscriptionsForUsers(userIds: string[]) {
  if (userIds.length === 0) return []
  const supabase = createServiceClient()
  const rows: RawRow[] = []
  for (let i = 0; i < userIds.length; i += USER_ID_BATCH_SIZE) {
    const batch = userIds.slice(i, i + USER_ID_BATCH_SIZE)
    const batchRows = await fetchAllPaged<RawRow>((from, to) =>
      supabase
        .from('push_subscriptions')
        .select('endpoint, p256dh, auth_key')
        .in('user_id', batch)
        .order('endpoint')
        .range(from, to),
    )
    rows.push(...batchRows)
  }
  return toSubscriptionRows(rows)
}

export async function sendPushToAll(payload: PushPayload): Promise<void> {
  if (!configureVapid()) return
  const supabase = createServiceClient()
  await bestEffort('sendPushToAll', async () => {
    const subs = await fetchAllPaged<RawRow>((from, to) =>
      supabase.from('push_subscriptions').select('endpoint, p256dh, auth_key').order('endpoint').range(from, to),
    )
    await deliverToSubs(toSubscriptionRows(subs), payload)
  })
}

// Envoie la notif "session imminente" aux utilisateurs dont la préférence
// `notif_imminence_scope` couvre le type de session :
//   isStakesSession = true  → 'all' + 'stakes-only'
//   isStakesSession = false → 'all' uniquement (sessions EL)
export async function sendImminencePush(payload: PushPayload, isStakesSession: boolean): Promise<void> {
  if (!configureVapid()) return
  const supabase = createServiceClient()

  const scopes = isStakesSession ? ['all', 'stakes-only'] : ['all']

  await bestEffort('sendImminencePush', async () => {
    const profiles = await fetchAllPaged<RawRow>((from, to) =>
      supabase.from('profiles').select('id').in('notif_imminence_scope', scopes).order('id').range(from, to),
    )
    const userIds = profiles.map((p) => p.id as string)
    await deliverToSubs(await fetchSubscriptionsForUsers(userIds), payload)
  })
}

// Envoie à UN abonnement précis (clés déjà en main, sans relire la base). Utile
// quand on cible l'appareil qui vient de s'abonner plutôt que tous ceux du user
// (évite de re-notifier un appareil déjà prévenu — cf. notif de rattrapage #115).
export async function sendPushToSubscription(
  sub:     { endpoint: string; p256dh: string; auth_key: string },
  payload: PushPayload,
): Promise<void> {
  if (!configureVapid()) return
  await deliverToSubs([sub], payload)
}

// Diffuse une ANNONCE PRODUIT (« Nouveautés ») aux utilisateurs ayant gardé l'opt-in
// `notif_announcements` (défaut true). Broadcast éditorial déclenché manuellement par
// l'équipe (endpoint admin), jamais par un cron. Même patron que `sendImminencePush` :
// on filtre d'abord les profils sur la préférence, puis on récupère leurs abonnements.
export async function sendAnnouncement(payload: PushPayload): Promise<void> {
  if (!configureVapid()) return
  const supabase = createServiceClient()

  await bestEffort('sendAnnouncement', async () => {
    const profiles = await fetchAllPaged<RawRow>((from, to) =>
      supabase.from('profiles').select('id').eq('notif_announcements', true).order('id').range(from, to),
    )
    const userIds = profiles.map((p) => p.id as string)
    await deliverToSubs(await fetchSubscriptionsForUsers(userIds), payload)
  })
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (!configureVapid()) return
  await bestEffort('sendPushToUser', async () => {
    await deliverToSubs(await fetchSubscriptionsForUsers([userId]), payload)
  })
}

/**
 * Push de groupe en deux temps (ex. les membres d'une ligue, #268) : lit d'abord les
 * abonnements de tout le lot en une fois (LÈVE si la lecture échoue), puis renvoie
 * l'envoi, qui ne lève jamais. On peut ainsi revendiquer une notif à usage unique
 * APRÈS avoir lu les destinataires : une lecture en échec ne brûle pas le claim.
 */
export async function prepareGroupPush(
  userIds: readonly string[],
): Promise<(payload: PushPayload) => Promise<void>> {
  if (!configureVapid()) return async () => {}
  const subs = await fetchSubscriptionsForUsers([...userIds])
  return (payload) => deliverToSubs(subs, payload)
}
