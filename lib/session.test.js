import { describe, it, expect } from 'vitest'
import { createSessionToken, verifySessionToken } from './session'

const key = 'test-key'

describe('session token', () => {
  it('round-trips a player id', () => {
    const t = createSessionToken('player-123', { key })
    expect(verifySessionToken(t, { key })).toBe('player-123')
  })

  it('rejects a token signed with another secret', () => {
    const t = createSessionToken('player-123', { key })
    expect(verifySessionToken(t, { key: 'other' })).toBeNull()
  })

  it('rejects a token whose player id was swapped', () => {
    const [, exp, sig] = createSessionToken('player-123', { key }).split('.')
    const forged = `${Buffer.from('someone-else').toString('base64url')}.${exp}.${sig}`
    expect(verifySessionToken(forged, { key })).toBeNull()
  })

  it('rejects an expired token', () => {
    const t = createSessionToken('player-123', { key, now: Date.now() - 100 * 86400 * 1000 })
    expect(verifySessionToken(t, { key })).toBeNull()
  })

  it('rejects junk and missing tokens', () => {
    for (const bad of [null, undefined, '', 'abc', 'a.b', 'a.b.c.d', 123]) expect(verifySessionToken(bad, { key })).toBeNull()
  })

  it('refuses to issue or accept anything when no secret is configured', () => {
    expect(createSessionToken('player-123', { key: null })).toBeNull()
    expect(verifySessionToken('x.1.y', { key: null })).toBeNull()
  })
})
