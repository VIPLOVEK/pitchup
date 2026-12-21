import { describe, it, expect, vi } from 'vitest'

const data = {
  players: [{ id: 'k', name: 'Kachan', avatar_url: 'k.png' }, { id: 'r', name: 'Rafi', avatar_url: null }],
  scored: [], confirmed: [],
}
vi.mock('./supabase', () => ({
  isSupabaseConfigured: () => true,
  supabaseAdmin: () => ({
    from: (table) => {
      let kind = table
      const q = {
        select(cols) { if (table === 'polls') kind = String(cols).includes('score_a') ? 'scored' : 'confirmed'; return q },
        eq() { return q }, not() { return q }, gte() { return q }, order() { return q },
        then(res) { return Promise.resolve({ data: data[kind], error: null }).then(res) },
      }
      return q
    },
  }),
}))

import handler from '../pages/api/leaderboard'

const run = async () => {
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this } }
  await handler({ method: 'GET', query: {} }, res)
  return res.body
}
const past = (d) => new Date(Date.now() - d * 86400000).toISOString()

describe('GET /api/leaderboard', () => {
  it('shows one row for a player who voted by name before making a profile', async () => {
    const older = { game_time: past(20), score_a: 3, score_b: 1, goals: [], defensive: [], no_shows: [], teams: { teamA: [{ name: 'Kachan' }, { name: 'Rafi', playerId: 'r' }], teamB: [] } }
    const newer = { game_time: past(5), score_a: 2, score_b: 0, goals: [], defensive: [], no_shows: [], teams: { teamA: [{ name: 'Kachan', playerId: 'k' }], teamB: [{ name: 'Rafi', playerId: 'r' }] } }
    data.scored = [older, newer]
    data.confirmed = [newer, older]

    const rows = await run()
    const kachan = rows.filter(r => r.name === 'Kachan')
    expect(kachan).toHaveLength(1)
    expect(kachan[0]).toMatchObject({ wins: 2, losses: 0, gamesPlayed: 2, streak: 2, avatar_url: 'k.png' })
    expect(rows).toHaveLength(2)
    const rafi = rows.find(r => r.name === 'Rafi')
    expect(rafi).toMatchObject({ wins: 1, losses: 1, gamesPlayed: 2 })
  })

  it('keeps people without a profile as their own rows', async () => {
    const g = { game_time: past(3), score_a: 1, score_b: 0, goals: [], defensive: [], no_shows: [], teams: { teamA: [{ name: 'Drop In' }], teamB: [{ name: 'Another Guest' }] } }
    data.scored = [g]; data.confirmed = [g]
    const rows = await run()
    expect(rows.map(r => r.name).sort()).toEqual(['Another Guest', 'Drop In'])
  })
})
