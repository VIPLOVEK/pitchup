import { verifyPin } from './players'

export const MAX_PIN_ATTEMPTS = 5
export const PIN_LOCK_MINUTES = 15

const lockedMessage = (minutes) =>
  `Too many wrong PINs. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`

export function lockMinutesLeft(player, now = Date.now()) {
  const until = player?.pin_locked_until ? new Date(player.pin_locked_until).getTime() : 0
  return until > now ? Math.ceil((until - now) / 60000) : 0
}

// Reserves one PIN attempt before the PIN is looked at. Claiming first (with
// a compare-and-set on the counter) is what stops a burst of simultaneous
// guesses: only five of them can ever get a claim, the rest are refused
// without being checked. If the counter columns don't exist yet (migration
// not run) this reports "unavailable" and the PIN is checked unrestricted.
async function claimAttempt(db, player, now) {
  let current = player
  for (let i = 0; i < 8; i++) {
    const left = lockMinutesLeft(current, now)
    if (left > 0) return { locked: left }

    const expired = !!current.pin_locked_until
    const used = expired ? 0 : (current.pin_failed_attempts || 0)
    if (used >= MAX_PIN_ATTEMPTS) return { locked: PIN_LOCK_MINUTES }

    const attempts = used + 1
    const patch = {
      pin_failed_attempts: attempts,
      pin_locked_until: attempts >= MAX_PIN_ATTEMPTS ? new Date(now + PIN_LOCK_MINUTES * 60000).toISOString() : null,
    }
    const { data, error } = await db.from('players').update(patch).eq('id', player.id)
      .eq('pin_failed_attempts', current.pin_failed_attempts || 0).select('id')
    if (error) {
      console.error('PIN attempt counter unavailable (run supabase-pin-lockout.sql):', error.message)
      return { unavailable: true }
    }
    if (data && data.length > 0) return { claimed: true, attempts }

    // Someone else moved the counter first — look again.
    const { data: fresh } = await db.from('players').select('pin_failed_attempts, pin_locked_until').eq('id', player.id).maybeSingle()
    if (!fresh) return { unavailable: true }
    current = { ...player, ...fresh }
  }
  return { locked: PIN_LOCK_MINUTES }
}

async function clearAttempts(db, id) {
  try {
    const { error } = await db.from('players').update({ pin_failed_attempts: 0, pin_locked_until: null }).eq('id', id)
    if (error) console.error('Could not reset PIN attempts:', error.message)
  } catch (e) { console.error('Could not reset PIN attempts:', e.message) }
}

// Checks a player's PIN with a lockout: 5 wrong tries locks the account for
// 15 minutes. A correct PIN resets the count.
// Returns { ok: true } or { ok: false, status, error } ready to send.
export async function checkPlayerPin(db, player, pin, { now = Date.now(), wrongMessage = 'PIN is incorrect' } = {}) {
  if (!player) return { ok: false, status: 401, error: wrongMessage }

  const claim = await claimAttempt(db, player, now)
  if (claim.locked) return { ok: false, status: 429, error: lockedMessage(claim.locked) }

  if (verifyPin(pin, player.pin_hash)) {
    if (claim.claimed) await clearAttempts(db, player.id)
    return { ok: true }
  }

  if (claim.claimed && claim.attempts >= MAX_PIN_ATTEMPTS) {
    return { ok: false, status: 429, error: lockedMessage(PIN_LOCK_MINUTES) }
  }
  const left = claim.claimed ? MAX_PIN_ATTEMPTS - claim.attempts : null
  const hint = left !== null && left <= 2 ? ` (${left} ${left === 1 ? 'try' : 'tries'} left before a ${PIN_LOCK_MINUTES}-minute lock)` : ''
  return { ok: false, status: 401, error: wrongMessage + hint }
}

// Withdraws any lockout — used when an admin resets or sets a player's PIN.
export async function clearPinLock(db, id) {
  await clearAttempts(db, id)
}
