import crypto from 'crypto'

export function hashPin(pin) {
  const salt = crypto.randomBytes(8).toString('hex')
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPin(pin, stored) {
  const [salt, hash] = (stored || '').split(':')
  if (!salt || !hash) return false
  const check = crypto.scryptSync(pin, salt, 32).toString('hex')
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(check, 'hex'))
}

// Escapes % _ \ so a player's name is matched literally by ilike() instead of
// treating those characters as wildcards ("A_B" would otherwise match "AxB").
export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, c => '\\' + c)
}

// A random 6-digit temporary PIN for an admin-initiated reset.
export function generateTempPin() {
  return String(crypto.randomInt(100000, 1000000))
}
