import { describe, it, expect } from 'vitest'
import { makePlayerKey } from './leaderboard'

const players = [{ id: 'k', name: 'Kachan' }, { id: 'r', name: 'Rafi' }, { id: 'a1', name: 'Alex' }, { id: 'a2', name: 'alex' }]
const key = makePlayerKey(players)

describe('makePlayerKey', () => {
  it('keys a signed-in entry on its profile id', () => {
    expect(key({ playerId: 'k', name: 'Kachan' })).toBe('id:k')
  })

  it('gives a name-only entry the same key as the profile that now has that name', () => {
    expect(key({ name: 'Kachan' })).toBe(key({ playerId: 'k', name: 'Kachan' }))
    expect(key({ name: 'KACHAN ' })).toBe('id:k')
  })

  it('keeps someone with no profile on a name key, matched without regard to letter case', () => {
    expect(key({ name: 'Some Guest' })).toBe('name:some guest')
    expect(key({ name: 'some guest' })).toBe(key({ name: 'SOME GUEST' }))
  })

  it('merges an entry from a deleted profile into the recreated one with that name', () => {
    expect(key({ playerId: 'old-deleted-id', name: 'Rafi' })).toBe('id:r')
  })

  it('leaves a deleted profile with no replacement on its own id', () => {
    expect(key({ playerId: 'gone', name: 'Nobody Now' })).toBe('id:gone')
  })

  it('does not merge by name when two profiles share that name', () => {
    expect(key({ name: 'Alex' })).toBe('name:alex')
    expect(key({ playerId: 'a1', name: 'Alex' })).toBe('id:a1')
    expect(key({ playerId: 'a2', name: 'alex' })).toBe('id:a2')
  })

  it('works with no profiles at all', () => {
    expect(makePlayerKey([])({ name: 'Kachan' })).toBe('name:kachan')
    expect(makePlayerKey(null)({ playerId: 'x', name: 'Kachan' })).toBe('id:x')
  })
})
