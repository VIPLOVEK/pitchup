// POST /api/players/login — log in to an existing profile with name + PIN
import { supabaseAdmin, isSupabaseConfigured } from '../../../lib/supabase'
import { hashPin, escapeLike } from '../../../lib/players'
import { checkPlayerPin } from '../../../lib/pinGuard'
import { setSessionCookie } from '../../../lib/session'

// Everything about the player except the secrets and the lockout bookkeeping
function publicProfile(player) {
  const { pin_hash, pin_failed_attempts, pin_locked_until, ...profile } = player
  return profile
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  if (!isSupabaseConfigured()) return res.status(503).json({ error: 'Database not configured yet.' })

  const { name, pin } = req.body
  if (!name || !pin) return res.status(400).json({ error: 'Name and PIN are required' })
  if (!/^\d{4,6}$/.test(pin)) return res.status(400).json({ error: 'PIN must be 4-6 digits' })

  try {
    const db = supabaseAdmin()
    const { data: player, error } = await db
      .from('players')
      .select('*')
      .ilike('name', escapeLike(name.trim()))
      .maybeSingle()
    if (error) throw error

    if (!player) {
      return res.status(401).json({ error: 'Name or PIN is incorrect' })
    }

    // An admin-reset profile has no PIN set — the entered PIN becomes the
    // player's new one.
    if (player.pin_hash === null) {
      const { data: updated, error: updateError } = await db
        .from('players')
        .update({ pin_hash: hashPin(pin) })
        .eq('id', player.id)
        .select('*')
        .single()
      if (updateError) throw updateError
      setSessionCookie(res, updated.id)
      return res.status(200).json(publicProfile(updated))
    }

    const check = await checkPlayerPin(db, player, pin, { wrongMessage: 'Name or PIN is incorrect' })
    if (!check.ok) return res.status(check.status).json({ error: check.error })

    setSessionCookie(res, player.id)
    return res.status(200).json(publicProfile(player))
  } catch (e) {
    return res.status(500).json({ error: e.message })
  }
}
