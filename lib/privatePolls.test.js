import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---- a tiny in-memory database for the route under test
const db = { polls: [], group_members: [], players: [] }
function table(name) {
  return {
    select() {
      const conds = []
      const q = {
        eq(c, v) { conds.push([c, v]); return q },
        in(c, vs) { conds.push([c, vs, 'in']); return q },
        limit() { return q },
        ilike(c, v) { conds.push([c, v.replace(/\\([\\%_])/g, '$1').toLowerCase(), 'ilike']); return q },
        then(res) { return Promise.resolve({ data: run(), error: null }).then(res) },
        single() { const r = run(); return Promise.resolve({ data: r[0] || null, error: r[0] ? null : { message: 'none' } }) },
        maybeSingle() { return Promise.resolve({ data: run()[0] || null, error: null }) },
      }
      const run = () => db[name].filter(row => conds.every(([c, v, kind]) => kind === 'in' ? v.includes(row[c]) : kind === 'ilike' ? String(row[c]).toLowerCase() === v : row[c] === v))
      return q
    },
  }
}
vi.mock('./supabase', () => ({
  isSupabaseConfigured: () => true,
  supabaseAdmin: () => ({ from: table }),
  supabase: {},
}))
vi.mock('./whatsapp', () => ({ sendWhatsAppAnnouncement: vi.fn(), sendWhatsAppCancellation: vi.fn() }))
vi.mock('./push', () => ({ sendPushToAll: vi.fn(), sendPushToPlayer: vi.fn(), isPushConfigured: () => false }))

import handler from '../pages/api/poll/[id]'
import { createSessionToken } from './session'
import { filterVisiblePolls } from './pollAccess'

const call = async (headers = {}, method = 'GET', body, pollId = 'priv1') => {
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this }, end() { return this }, setHeader() {} }
  await handler({ method, query: { id: pollId }, headers, body }, res)
  return res
}
const cookieFor = (playerId) => ({ cookie: `pitchup_session=${encodeURIComponent(createSessionToken(playerId))}` })

beforeEach(() => {
  process.env.ADMIN_PASSWORD = 'admin-pw'
  db.polls = [
    { id: 'priv1', status: 'confirmed', visibility: 'groups', group_ids: ['g1'], players: [{ name: 'Kachan', playerId: 'member' }], teams: { teamA: [], teamB: [] }, version: 1, slots: [], max_players: 10, min_players: 2 },
    { id: 'pub1', status: 'confirmed', visibility: 'all', group_ids: [], players: [], teams: { teamA: [], teamB: [] }, version: 1, slots: [], max_players: 10, min_players: 2 },
  ]
  db.group_members = [
    { group_id: 'g1', player_id: 'member', status: 'approved' },
    { group_id: 'g1', player_id: 'pending', status: 'pending' },
  ]
})

describe('private games on GET /api/poll/[id]', () => {
  it('refuses an anonymous visitor', async () => {
    const r = await call()
    expect(r.statusCode).toBe(403)
    expect(r.body.players).toBeUndefined()
  })

  it('shows it to an approved member signed in with a valid cookie', async () => {
    const r = await call(cookieFor('member'))
    expect(r.statusCode).toBe(200)
    expect(r.body.id).toBe('priv1')
  })

  it('refuses someone signed in who is not in the group', async () => {
    expect((await call(cookieFor('outsider'))).statusCode).toBe(403)
  })

  it('refuses a member whose membership is still pending', async () => {
    expect((await call(cookieFor('pending'))).statusCode).toBe(403)
  })

  it('refuses a forged cookie that names a real member', async () => {
    const forged = { cookie: `pitchup_session=${encodeURIComponent(Buffer.from('member').toString('base64url') + '.9999999999.AAAA')}` }
    expect((await call(forged)).statusCode).toBe(403)
  })

  it('lets the admin in with the admin password', async () => {
    expect((await call({ authorization: 'Bearer admin-pw' })).statusCode).toBe(200)
  })

  it('refuses a wrong admin password', async () => {
    expect((await call({ authorization: 'Bearer nope' })).statusCode).toBe(403)
  })

  it('leaves public games open to everyone', async () => {
    const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this } }
    await handler({ method: 'GET', query: { id: 'pub1' }, headers: {} }, res)
    expect(res.statusCode).toBe(200)
  })
})

describe('voting in a private game', () => {
  const vote = { name: 'Newbie', slots: [], tentative: true, playerId: 'member' }

  it('needs a signed-in session, and ignores a profile id claimed in the request body', async () => {
    const r = await call({}, 'POST', vote)
    expect(r.statusCode).toBe(401)
    expect(r.body.code).toBe('login_required')
  })

  it('refuses a signed-in non-member even when the body claims a member id', async () => {
    const r = await call(cookieFor('outsider'), 'POST', vote)
    expect(r.statusCode).toBe(403)
  })
})

describe('filterVisiblePolls (home page list)', () => {
  const dbApi = { from: table }
  const polls = () => db.polls

  it('drops private games for an anonymous visitor but keeps public ones', async () => {
    const r = await filterVisiblePolls(dbApi, polls(), { headers: {} })
    expect(r.map(p => p.id)).toEqual(['pub1'])
  })

  it('keeps a private game for a member', async () => {
    const r = await filterVisiblePolls(dbApi, polls(), { headers: cookieFor('member') })
    expect(r.map(p => p.id).sort()).toEqual(['priv1', 'pub1'])
  })
})

describe('voting under a name that belongs to a profile', () => {
  beforeEach(() => { db.players = [{ id: 'member', name: 'Kachan' }, { id: 'other', name: 'Rafi' }] })
  const asKachan = { name: 'Kachan', slots: [], tentative: true }

  it('asks for the PIN when nobody is signed in', async () => {
    const r = await call({}, 'POST', asKachan, 'pub1')
    expect(r.statusCode).toBe(401)
    expect(r.body.code).toBe('login_required')
    expect(r.body.name).toBe('Kachan')
  })

  it('ignores a profile id claimed in the body when it does not match the signed-in player', async () => {
    const r = await call(cookieFor('other'), 'POST', { ...asKachan, playerId: 'member' }, 'pub1')
    expect(r.statusCode).toBe(403)
  })

  it('accepts the signed-in owner of the name', async () => {
    const r = await call(cookieFor('member'), 'POST', asKachan, 'pub1')
    expect([401, 403]).not.toContain(r.statusCode)
  })

  it('still lets an anonymous name that has no profile vote', async () => {
    const r = await call({}, 'POST', { name: 'Some Guest', slots: [], tentative: true }, 'pub1')
    expect([401, 403]).not.toContain(r.statusCode)
  })

  it('applies to declining too', async () => {
    db.polls[1].status = 'open'
    const r = await call({}, 'PUT', { name: 'Kachan' }, 'pub1')
    expect(r.statusCode).toBe(401)
    expect(r.body.code).toBe('login_required')
  })
})
