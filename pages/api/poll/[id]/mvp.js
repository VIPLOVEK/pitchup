// POST /api/poll/[id]/mvp — cast or update a Man of the Match vote
import { resolveNameIdentity } from '../../../../lib/identity'
import { supabaseAdmin, isSupabaseConfigured } from '../../../../lib/supabase'
import { requirePollAccess } from '../../../../lib/pollAccess'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  if (!isSupabaseConfigured()) return res.status(503).json({ error: 'Database not configured' })

  const { id } = req.query
  const { voterName, votedFor } = req.body
  if (!voterName?.trim() || !votedFor?.trim()) {
    return res.status(400).json({ error: 'voterName and votedFor are required' })
  }

  try {
    const db = supabaseAdmin()
    const identity = await resolveNameIdentity(db, req, voterName)
    if (!identity.ok) return res.status(identity.status).json(identity.body)
    const { data: poll, error: fetchErr } = await db
      .from('polls')
      .select('mvp_votes, status, score_a, score_b, teams, visibility, group_ids')
      .eq('id', id)
      .single()
    if (fetchErr || !poll) return res.status(404).json({ error: 'Poll not found' })
    if (!(await requirePollAccess(db, poll, req, res))) return
    if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Game must be confirmed' })
    if (poll.score_a == null || poll.score_b == null) {
      return res.status(400).json({ error: 'Score not yet entered' })
    }

    const played = new Set([...(poll.teams?.teamA || []), ...(poll.teams?.teamB || [])]
      .filter(p => !p.isGuest).map(p => p.name.toLowerCase()))
    if (!played.has(voterName.trim().toLowerCase())) {
      return res.status(403).json({ error: 'Only players from this game can vote for MVP' })
    }
    if (!played.has(votedFor.trim().toLowerCase())) {
      return res.status(400).json({ error: 'That player was not in this game' })
    }
    if (voterName.trim().toLowerCase() === votedFor.trim().toLowerCase()) {
      return res.status(400).json({ error: "You can't vote for yourself" })
    }

    // Replace existing vote by this voter, or append new one
    const existing = (poll.mvp_votes || []).filter(
      v => v.voterName.toLowerCase() !== voterName.trim().toLowerCase()
    )
    const updated = [...existing, { voterName: voterName.trim(), votedFor: votedFor.trim() }]

    const { error } = await db.from('polls').update({ mvp_votes: updated }).eq('id', id)
    if (error) throw error
    return res.status(200).json({ mvpVotes: updated })
  } catch (e) {
    return res.status(500).json({ error: e.message })
  }
}
