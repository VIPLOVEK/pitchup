import crypto from 'crypto'

// A signed "who is logged in" cookie, set when a player signs in or creates a
// profile. It exists so the server can tell who is asking for a private
// game — the profile id kept in the browser's localStorage is just a label
// anyone can type, while this can't be forged without the server secret.
const COOKIE = 'pitchup_session'
const MAX_AGE_DAYS = 90

function secret() {
  const s = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD
  return s ? `pitchup-session:${s}` : null
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url')
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8')
const sign = (payload, key) => crypto.createHmac('sha256', key).update(payload).digest('base64url')

export function createSessionToken(playerId, { now = Date.now(), key = secret() } = {}) {
  if (!key || !playerId) return null
  const exp = Math.floor(now / 1000) + MAX_AGE_DAYS * 86400
  const payload = `${b64(String(playerId))}.${exp}`
  return `${payload}.${sign(payload, key)}`
}

// Returns the player id the token was issued to, or null if it's missing,
// altered, expired, or this server has no secret configured.
export function verifySessionToken(token, { now = Date.now(), key = secret() } = {}) {
  if (!key || !token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [idPart, expPart, sig] = parts
  const expected = sign(`${idPart}.${expPart}`, key)
  const a = Buffer.from(sig), b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  if (!(Number(expPart) > Math.floor(now / 1000))) return null
  try { return unb64(idPart) } catch { return null }
}

function readCookie(req, name) {
  const header = req?.headers?.cookie
  if (!header) return null
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}

/** The signed-in player's id for this request, or null. */
export function getSessionPlayerId(req) {
  return verifySessionToken(readCookie(req, COOKIE))
}

const cookieAttrs = () => `Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`

export function setSessionCookie(res, playerId) {
  const token = createSessionToken(playerId)
  if (!token) return
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; ${cookieAttrs()}; Max-Age=${MAX_AGE_DAYS * 86400}`)
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; ${cookieAttrs()}; Max-Age=0`)
}
