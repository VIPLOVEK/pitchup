import { describe, it, expect, beforeEach } from 'vitest'
import { resolveNameIdentity } from './identity'
import { createSessionToken } from './session'

let players = []
const db = {
  from: () => ({
    select: () => {
      let pattern = null
      const q = {
        ilike(_c, v) { pattern = v.replace(/\\([\\%_])/g, '$1').toLowerCase(); return q },
        limit() { return q },
        then(res) { return Promise.resolve({ data: players.filter(p => p.name.toLowerCase() === pattern), error: null }).then(res) },
      }
      return q
    },
  }),
}
const asUser = (id) => ({ headers: id ? { cookie: `pitchup_session=${encodeURIComponent(createSessionToken(id))}` } : {} })

beforeEach(() => {
  process.env.ADMIN_PASSWORD = 'admin-pw'
  players = [{ id: 'k', name: 'Kachan' }, { id: 'r', name: 'Rafi' }]
})

describe('resolveNameIdentity', () => {
  it('lets anyone use a name nobody has a profile for', async () => {
    expect(await resolveNameIdentity(db, asUser(null), 'Some Guest')).toEqual({ ok: true, profileId: null })
  })

  it('refuses a profile name when not signed in, and says whose PIN to ask for', async () => {
    const r = await resolveNameIdentity(db, asUser(null), 'kachan')
    expect(r.ok).toBe(false)
    expect(r.status).toBe(401)
    expect(r.body.code).toBe('login_required')
    expect(r.body.name).toBe('Kachan')
  })

  it('lets the signed-in owner use their name, in any letter case', async () => {
    const r = await resolveNameIdentity(db, asUser('k'), 'KACHAN')
    expect(r).toEqual({ ok: true, profileId: 'k' })
  })

  it('refuses someone signed in as a different player', async () => {
    const r = await resolveNameIdentity(db, asUser('r'), 'Kachan')
    expect(r.ok).toBe(false)
    expect(r.status).toBe(403)
  })

  it('treats a blank name as anonymous', async () => {
    expect((await resolveNameIdentity(db, asUser(null), '  ')).ok).toBe(true)
  })

  it('fails closed when the lookup errors', async () => {
    const broken = { from: () => ({ select: () => ({ ilike() { return this }, limit() { return this }, then(r) { return Promise.resolve({ data: null, error: new Error('db down') }).then(r) } }) }) }
    await expect(resolveNameIdentity(broken, asUser('k'), 'Kachan')).rejects.toThrow('db down')
  })
})
