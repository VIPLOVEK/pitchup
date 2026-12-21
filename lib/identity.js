import { getSessionPlayerId } from './session'
import { escapeLike } from './players'

// A name that belongs to a profile may only be used by someone signed in as
// that profile (the signed session cookie). Anonymous names — nobody has a
// profile with that name — stay open to anyone, as before.
//
// Returns { ok: true, profileId } where profileId is the profile the name
// belongs to (or null for an anonymous name), or { ok: false, status, body }
// ready to send. Fails closed: a lookup error throws rather than letting the
// request through.
export async function resolveNameIdentity(db, req, name) {
  const trimmed = (name || '').trim()
  if (!trimmed) return { ok: true, profileId: null }

  const { data: rows, error } = await db.from('players').select('id, name').ilike('name', escapeLike(trimmed)).limit(5)
  if (error) throw error
  if (!rows || rows.length === 0) return { ok: true, profileId: null }

  const sessionId = getSessionPlayerId(req)
  const mine = sessionId && rows.find(r => r.id === sessionId)
  if (mine) return { ok: true, profileId: mine.id }

  if (!sessionId) {
    return {
      ok: false,
      status: 401,
      body: { error: 'That name belongs to a player with a profile — enter their PIN to continue.', code: 'login_required', name: rows[0].name },
    }
  }
  return { ok: false, status: 403, body: { error: 'That name belongs to another player.', code: 'name_taken' } }
}
