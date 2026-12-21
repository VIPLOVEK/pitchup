import webpush from 'web-push'
import { supabaseAdmin, isSupabaseConfigured } from './supabase'

export function isPushConfigured() {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
}

function configure() {
  webpush.setVapidDetails(
    `mailto:${process.env.VAPID_CONTACT_EMAIL || 'admin@example.com'}`,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  )
}

// Sends one payload to a list of subscriptions. Subscriptions the push
// service reports as gone (404/410) are removed so the table doesn't
// accumulate dead endpoints.
async function deliver(db, subs, payload) {
  if (!subs || subs.length === 0) return
  configure()
  const body = JSON.stringify(payload)
  const staleIds = []

  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body)
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) staleIds.push(sub.id)
      else console.error('Push send failed:', e.message)
    }
  }))

  if (staleIds.length > 0) {
    await db.from('push_subscriptions').delete().in('id', staleIds)
  }
}

// Sends a notification ({title, body, url}) to every stored subscription.
// Only for things that are really for everyone (announcements, public
// games) — anything about a particular game should use sendPushToPollAudience.
export async function sendPushToAll(payload) {
  if (!isPushConfigured() || !isSupabaseConfigured()) return
  const db = supabaseAdmin()
  const { data: subs, error } = await db.from('push_subscriptions').select('id, endpoint, keys')
  if (error) throw error
  await deliver(db, subs, payload)
}

// Sends a notification about one game to the people it concerns: everyone
// for a public game, but only approved members of its groups for a private
// one. A device that isn't linked to a profile has no way to prove it's in
// the group, so it gets nothing for a private game.
export async function sendPushToPollAudience(poll, payload) {
  if (poll?.visibility !== 'groups') return sendPushToAll(payload)
  if (!isPushConfigured() || !isSupabaseConfigured()) return

  const groupIds = poll.group_ids || []
  if (groupIds.length === 0) return
  const db = supabaseAdmin()
  const { data: members, error: memErr } = await db
    .from('group_members').select('player_id').in('group_id', groupIds).eq('status', 'approved')
  if (memErr) throw memErr
  const playerIds = [...new Set((members || []).map(m => m.player_id))]
  if (playerIds.length === 0) return

  const { data: subs, error } = await db.from('push_subscriptions').select('id, endpoint, keys').in('player_id', playerIds)
  if (error) throw error
  await deliver(db, subs, payload)
}

// Sends a notification to a specific player's subscribed devices.
export async function sendPushToPlayer(db, playerId, payload) {
  if (!isPushConfigured() || !playerId) return
  configure()
  const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, keys').eq('player_id', playerId)
  if (!subs?.length) return
  const body = JSON.stringify(payload)
  const staleIds = []
  await Promise.all(subs.map(async sub => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body)
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) staleIds.push(sub.id)
    }
  }))
  if (staleIds.length) await db.from('push_subscriptions').delete().in('id', staleIds)
}
