import { describe, it, expect, vi, beforeEach } from 'vitest'

const sent = []
vi.mock('web-push', () => ({
  default: {
    setVapidDetails: () => {},
    sendNotification: async (sub) => { sent.push(sub.endpoint) },
  },
}))

const data = { push_subscriptions: [], group_members: [] }
function table(name) {
  return {
    select() {
      const conds = []
      const q = {
        eq(c, v) { conds.push([c, v]); return q },
        in(c, vs) { conds.push([c, vs, 'in']); return q },
        then(res) {
          const rows = data[name].filter(r => conds.every(([c, v, kind]) => kind === 'in' ? v.includes(r[c]) : r[c] === v))
          return Promise.resolve({ data: rows, error: null }).then(res)
        },
      }
      return q
    },
    delete() { return { in: () => Promise.resolve({}) } },
  }
}
vi.mock('./supabase', () => ({ isSupabaseConfigured: () => true, supabaseAdmin: () => ({ from: table }) }))

import { sendPushToPollAudience } from './push'

beforeEach(() => {
  process.env.VAPID_PUBLIC_KEY = 'pub'
  process.env.VAPID_PRIVATE_KEY = 'priv'
  sent.length = 0
  data.push_subscriptions = [
    { id: 's1', endpoint: 'member-device', keys: {}, player_id: 'member' },
    { id: 's2', endpoint: 'outsider-device', keys: {}, player_id: 'outsider' },
    { id: 's3', endpoint: 'pending-device', keys: {}, player_id: 'pending' },
    { id: 's4', endpoint: 'anonymous-device', keys: {}, player_id: null },
  ]
  data.group_members = [
    { group_id: 'g1', player_id: 'member', status: 'approved' },
    { group_id: 'g1', player_id: 'pending', status: 'pending' },
    { group_id: 'g2', player_id: 'outsider', status: 'approved' },
  ]
})

describe('sendPushToPollAudience', () => {
  it('sends a public game to every subscriber', async () => {
    await sendPushToPollAudience({ visibility: 'all' }, { title: 'x' })
    expect(sent.sort()).toEqual(['anonymous-device', 'member-device', 'outsider-device', 'pending-device'])
  })

  it('sends a private game only to approved members of its groups', async () => {
    await sendPushToPollAudience({ visibility: 'groups', group_ids: ['g1'] }, { title: 'x' })
    expect(sent).toEqual(['member-device'])
  })

  it('reaches members of any of several groups', async () => {
    await sendPushToPollAudience({ visibility: 'groups', group_ids: ['g1', 'g2'] }, { title: 'x' })
    expect(sent.sort()).toEqual(['member-device', 'outsider-device'])
  })

  it('sends a private game with no groups to nobody', async () => {
    await sendPushToPollAudience({ visibility: 'groups', group_ids: [] }, { title: 'x' })
    expect(sent).toEqual([])
  })

  it('does nothing when push is not configured', async () => {
    delete process.env.VAPID_PUBLIC_KEY
    await sendPushToPollAudience({ visibility: 'groups', group_ids: ['g1'] }, { title: 'x' })
    expect(sent).toEqual([])
  })
})
