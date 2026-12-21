import { formatSlot } from './teams'
import { evaluatePollUpdate } from './pollStatus'
import { buildConfirmedTeams } from './buildTeams'
import { sendWhatsAppAnnouncement, sendWhatsAppCancellation } from './whatsapp'
import { sendPushToPollAudience } from './push'

// Applies any status change (confirm/cancel) triggered by the cutoff or
// player count, persists it, and fires the matching WhatsApp message.
// Uses the `version` column for optimistic locking: if another request
// already wrote the same change first, just return the fresh row.
export async function applyPollUpdate(db, poll) {
  const result = evaluatePollUpdate(poll)
  if (!result) return poll
  const { eligiblePlayers, ...update } = result

  // Build the teams exactly as the admin's Confirm button would (skill
  // ratings, squad / club-split games, rotation fairness, pins), from the
  // players still eligible after any closed slots were dropped.
  if (update.status === 'confirmed') {
    update.teams = await buildConfirmedTeams(db, poll, eligiblePlayers)
  }

  const { data: updated, error } = await db
    .from('polls')
    .update({ ...update, version: poll.version + 1 })
    .eq('id', poll.id)
    .eq('version', poll.version)
    .select()
    .maybeSingle()
  if (error) throw error

  if (!updated) {
    const { data: fresh, error: fetchErr } = await db.from('polls').select('*').eq('id', poll.id).single()
    if (fetchErr) throw fetchErr
    return fresh
  }

  if (update.status === 'confirmed') {
    try {
      await sendWhatsAppAnnouncement({
        poll: { ...updated, players_count: updated.players.length },
        teamA: updated.teams.teamA,
        teamB: updated.teams.teamB,
        gameTime: formatSlot(updated.game_time),
      })
    } catch (e) {
      console.error('WhatsApp notification failed (non-fatal):', e.message)
    }
    try {
      await sendPushToPollAudience(updated, {
        title: '⚽ Game on!',
        body: `${updated.title} is confirmed for ${formatSlot(updated.game_time)} at ${updated.location}.`,
        url: `/poll/${updated.id}`,
      })
    } catch (e) {
      console.error('Push notification failed (non-fatal):', e.message)
    }
  } else if (update.status === 'cancelled') {
    try {
      await sendWhatsAppCancellation({ poll: updated })
    } catch (e) {
      console.error('WhatsApp cancellation failed (non-fatal):', e.message)
    }
    try {
      await sendPushToPollAudience(updated, {
        title: '❌ Game cancelled',
        body: `${updated.title} at ${updated.location} has been cancelled — not enough players joined.`,
        url: `/poll/${updated.id}`,
      })
    } catch (e) {
      console.error('Push notification failed (non-fatal):', e.message)
    }
  }

  return updated
}
