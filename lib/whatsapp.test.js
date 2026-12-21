import { describe, it, expect, vi, beforeEach } from 'vitest'
import { sendWhatsAppPollCreated, sendWhatsAppAnnouncement, sendWhatsAppReminder, sendWhatsAppCancellation } from './whatsapp'

const poll = (visibility) => ({ id: 'x', title: 'Tuesday', location: 'Sully', slots: ['2026-12-29T18:00:00.000Z'], min_players: 6, max_players: 16, visibility, players_count: 3 })

beforeEach(() => {
  process.env.WHATSAPP_PHONE_NUMBER_ID = 'n'
  process.env.WHATSAPP_ACCESS_TOKEN = 't'
  process.env.WHATSAPP_GROUP_RECIPIENT = '15550000000'
  global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }))
})

describe('WhatsApp and private games', () => {
  const sends = [
    ['created', p => sendWhatsAppPollCreated({ poll: p })],
    ['confirmed', p => sendWhatsAppAnnouncement({ poll: p, teamA: [], teamB: [], gameTime: 'Tue' })],
    ['reminder', p => sendWhatsAppReminder({ poll: p })],
    ['cancelled', p => sendWhatsAppCancellation({ poll: p })],
  ]
  for (const [name, send] of sends) {
    it(`posts the "${name}" message for a public game`, async () => {
      await send(poll('all'))
      expect(global.fetch).toHaveBeenCalledTimes(1)
    })
    it(`never posts the "${name}" message for a private game`, async () => {
      const r = await send(poll('groups'))
      expect(global.fetch).not.toHaveBeenCalled()
      expect(r.skipped).toBeTruthy()
    })
  }
})
