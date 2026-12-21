import { describe, it, expect } from 'vitest'
import { checkPlayerPin, MAX_PIN_ATTEMPTS, PIN_LOCK_MINUTES } from './pinGuard'
import { hashPin } from './players'

// Minimal in-memory stand-in for the players table, enough for the guard's
// update().eq().eq().select() compare-and-set and its re-read.
function fakeDb(row, { missingColumns = false } = {}) {
  return {
    from() {
      return {
        update(patch) {
          const conds = []
          const q = {
            eq(col, val) { conds.push([col, val]); return q },
            select() {
              if (missingColumns && ('pin_failed_attempts' in patch)) return Promise.resolve({ data: null, error: { message: 'column does not exist' } })
              const match = conds.every(([c, v]) => (row[c] ?? 0) === v || row[c] === v)
              if (match) Object.assign(row, patch)
              return Promise.resolve({ data: match ? [{ id: row.id }] : [], error: null })
            },
            then(res) { Object.assign(row, patch); return Promise.resolve({ error: null }).then(res) },
          }
          return q
        },
        select() {
          const q = { eq() { return q }, maybeSingle: () => Promise.resolve({ data: { pin_failed_attempts: row.pin_failed_attempts, pin_locked_until: row.pin_locked_until } }) }
          return q
        },
      }
    },
  }
}

const mkPlayer = () => ({ id: 'p1', pin_hash: hashPin('4321'), pin_failed_attempts: 0, pin_locked_until: null })

describe('checkPlayerPin', () => {
  it('accepts the right PIN', async () => {
    const row = mkPlayer()
    expect((await checkPlayerPin(fakeDb(row), row, '4321')).ok).toBe(true)
  })

  it('locks the account after the allowed number of wrong PINs, even for the right PIN afterwards', async () => {
    const row = mkPlayer()
    const db = fakeDb(row)
    let last
    for (let i = 0; i < MAX_PIN_ATTEMPTS; i++) last = await checkPlayerPin(db, { ...row }, '0000')
    expect(last.status).toBe(429)
    const after = await checkPlayerPin(db, { ...row }, '4321')
    expect(after.ok).toBe(false)
    expect(after.status).toBe(429)
    expect(after.error).toMatch(/Try again in/)
  })

  it('warns when only a couple of tries are left', async () => {
    const row = mkPlayer()
    const db = fakeDb(row)
    const results = []
    for (let i = 0; i < 3; i++) results.push(await checkPlayerPin(db, { ...row }, '0000'))
    expect(results[0].error).toBe('PIN is incorrect')
    expect(results[2].error).toMatch(/2 tries left/)
  })

  it('resets the count after a correct PIN', async () => {
    const row = mkPlayer()
    const db = fakeDb(row)
    await checkPlayerPin(db, { ...row }, '0000')
    await checkPlayerPin(db, { ...row }, '0000')
    expect(row.pin_failed_attempts).toBe(2)
    expect((await checkPlayerPin(db, { ...row }, '4321')).ok).toBe(true)
    expect(row.pin_failed_attempts).toBe(0)
  })

  it('lets the player back in once the lock has expired', async () => {
    const row = { ...mkPlayer(), pin_failed_attempts: MAX_PIN_ATTEMPTS, pin_locked_until: new Date(Date.now() - 1000).toISOString() }
    expect((await checkPlayerPin(fakeDb(row), { ...row }, '4321')).ok).toBe(true)
  })

  it('a burst of simultaneous guesses only gets the allowed number of real checks', async () => {
    const row = mkPlayer()
    const db = fakeDb(row)
    const results = await Promise.all(Array.from({ length: 40 }, () => checkPlayerPin(db, { ...row }, '0000')))
    const checked = results.filter(r => r.status === 401).length
    expect(checked).toBeLessThan(MAX_PIN_ATTEMPTS)
    expect(results.filter(r => r.status === 429).length).toBeGreaterThanOrEqual(40 - MAX_PIN_ATTEMPTS)
    expect(new Date(row.pin_locked_until).getTime()).toBeGreaterThan(Date.now() + (PIN_LOCK_MINUTES - 1) * 60000)
  })

  it('still checks the PIN (no limit) when the counter columns are missing', async () => {
    const row = mkPlayer()
    const db = fakeDb(row, { missingColumns: true })
    expect((await checkPlayerPin(db, { ...row }, '4321')).ok).toBe(true)
    expect((await checkPlayerPin(db, { ...row }, '9999')).status).toBe(401)
  })

  it('treats a missing player as a wrong PIN', async () => {
    expect((await checkPlayerPin(fakeDb({}), null, '1234')).status).toBe(401)
  })
})
