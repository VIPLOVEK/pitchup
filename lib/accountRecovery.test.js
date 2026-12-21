import { describe, it, expect, vi, beforeEach } from 'vitest'
import { generateTempPin, hashPin, verifyPin } from './players'

const db = { players: [] }
const updates = []
vi.mock('./supabase', () => ({
  isSupabaseConfigured: () => true,
  supabaseAdmin: () => ({
    from: () => ({
      select() {
        const q = { ilike() { return q }, eq() { return q }, maybeSingle: () => Promise.resolve({ data: db.players[0] || null, error: null }) }
        return q
      },
      update(patch) { updates.push(patch); const q = { eq() { return q }, select() { return q }, single: () => Promise.resolve({ data: { ...db.players[0], ...patch }, error: null }), then(r) { return Promise.resolve({ error: null }).then(r) } }; return q },
    }),
  }),
}))

import login from '../pages/api/players/login'

const post = async (body) => {
  const res = { statusCode: 200, body: null, headers: {}, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this }, setHeader(k, v) { this.headers[k] = v } }
  await login({ method: 'POST', body, headers: {} }, res)
  return res
}

beforeEach(() => { updates.length = 0; process.env.ADMIN_PASSWORD = 'admin-pw' })

describe('temporary PIN', () => {
  it('is 6 digits and valid as a PIN', () => {
    for (let i = 0; i < 50; i++) expect(generateTempPin()).toMatch(/^\d{6}$/)
  })
  it('works as the account PIN once hashed', () => {
    const pin = generateTempPin()
    expect(verifyPin(pin, hashPin(pin))).toBe(true)
  })
})

describe('logging in to a profile that has no PIN', () => {
  it('no longer lets whoever types the name first set the PIN', async () => {
    db.players = [{ id: 'p1', name: 'Rafi', pin_hash: null }]
    const r = await post({ name: 'Rafi', pin: '1234' })
    expect(r.statusCode).toBe(403)
    expect(r.body.error).toMatch(/ask the admin/i)
    expect(updates).toEqual([])
    expect(r.headers['Set-Cookie']).toBeUndefined()
  })
})
