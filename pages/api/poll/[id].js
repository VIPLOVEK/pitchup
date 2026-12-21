// GET  /api/poll/[id] — fetch poll state
// POST /api/poll/[id] — cast a vote
import { supabaseAdmin, isSupabaseConfigured } from '../../../lib/supabase'
import { getActivePlayers, getWaitlist, removePlayerFromTeams, syncPlayerInTeams } from '../../../lib/teams'
import { applyPollUpdate } from '../../../lib/applyPollUpdate'
import { sendPushToPollAudience, sendPushToPlayer } from '../../../lib/push'
import { checkPlayerPin } from '../../../lib/pinGuard'
import { requirePollAccess } from '../../../lib/pollAccess'
import { resolveNameIdentity } from '../../../lib/identity'
import { getSessionPlayerId } from '../../../lib/session'



export default async function handler(req, res) {
  const { id } = req.query

  if (!isSupabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured yet.' })
  }

  const db = supabaseAdmin()

  if (req.method === 'GET') {
    try {
      const { data, error } = await db.from('polls').select('*').eq('id', id).single()
      if (error || !data) return res.status(404).json({ error: 'Poll not found' })
      if (!(await requirePollAccess(db, data, req, res))) return
      const poll = await applyPollUpdate(db, data)
      return res.status(200).json(poll)
    } catch (e) {
      return res.status(500).json({ error: e.message })
    }
  }

  if (req.method === 'POST') {
    let { name, slots: votedSlots, playerId, positions, guests, note, guestPositions, tentative, yearOfBirth, clubTeam } = req.body
    if (!name) return res.status(400).json({ error: 'name is required' })
    const guestCount = Math.min(Math.max(0, parseInt(guests, 10) || 0), 2)
    const safeGuestPositions = Array.isArray(guestPositions) ? guestPositions.slice(0, guestCount) : []
    const noteText = note?.toString().trim().slice(0, 80) || null

    const MAX_RETRIES = 5
    try {
      // The profile id sent in the body is only a claim; who the name really
      // belongs to is decided here, from the signed login cookie.
      const identity = await resolveNameIdentity(db, req, name)
      if (!identity.ok) return res.status(identity.status).json(identity.body)
      playerId = identity.profileId

      for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        const { data: poll, error: fetchErr } = await db.from('polls').select('*').eq('id', id).single()
        if (fetchErr || !poll) return res.status(404).json({ error: 'Poll not found' })

        // For open polls, lazily evaluate auto-confirm/cancel; confirmed polls accept waitlist joins
        const current = poll.status === 'open' ? await applyPollUpdate(db, poll) : poll
        if (current.status === 'cancelled') {
          return res.status(400).json({ error: 'Poll has been cancelled' })
        }
        // Confirmed polls are full — slot selection not needed; new player joins the waitlist
        if (!tentative && current.status === 'open' && (!Array.isArray(votedSlots) || votedSlots.length === 0)) {
          return res.status(400).json({ error: 'slots are required' })
        }

        if (current.visibility === 'groups') {
          // Who is voting comes from the signed login cookie, never from the
          // request body — a profile id alone is public and easy to claim.
          const sessionId = getSessionPlayerId(req)
          if (!sessionId) {
            return res.status(401).json({ error: 'Sign in with your profile to vote in this private game.', code: 'login_required' })
          }
          playerId = sessionId
          const { data: membership, error: memErr } = await db
            .from('group_members')
            .select('group_id')
            .eq('player_id', playerId)
            .eq('status', 'approved')
            .in('group_id', current.group_ids)
            .maybeSingle()
          if (memErr) throw memErr
          if (!membership) {
            return res.status(403).json({ error: 'This game is restricted to specific groups you are not a member of.' })
          }
        }

        const players = current.players || []
        const existingIdx = players.findIndex(p => p.name?.toLowerCase() === name.trim().toLowerCase())
        if (existingIdx !== -1 && players[existingIdx].playerId && players[existingIdx].playerId !== playerId) {
          return res.status(403).json({ error: 'That name belongs to a player with a profile — log in to change this vote.' })
        }

        // Look up avatar and birth year for players with a profile so they're available in team displays
        let avatarUrl = null
        let resolvedBirthYear = null
        if (playerId) {
          const { data: profile } = await db.from('players').select('avatar_url, year_of_birth').eq('id', playerId).maybeSingle()
          avatarUrl = profile?.avatar_url || null
          resolvedBirthYear = profile?.year_of_birth || null
          // Auto-save birth year to player profile if they didn't have one
          if (!resolvedBirthYear && yearOfBirth) {
            const parsed = parseInt(yearOfBirth, 10)
            if (parsed >= 1940 && parsed <= new Date().getFullYear() - 10) {
              resolvedBirthYear = parsed
              await db.from('players').update({ year_of_birth: parsed }).eq('id', playerId)
            }
          }
        }

        let updatedPlayers
        if (existingIdx !== -1) {
          // Update existing entry — player is changing their slot selection
          updatedPlayers = players.map((p, idx) =>
            idx === existingIdx
              ? { ...p, slots: votedSlots || [], tentative: tentative || false, guests: guestCount, guestPositions: safeGuestPositions, note: noteText, ...(avatarUrl ? { avatar_url: avatarUrl } : {}), ...(resolvedBirthYear ? { year_of_birth: resolvedBirthYear } : {}), ...(clubTeam !== undefined ? { club_team: clubTeam || null } : {}) }
              : p
          )
        } else {
          updatedPlayers = [
            ...players,
            { name: name.trim(), slots: votedSlots || [], tentative: tentative || false, playerId: playerId || null, positions: positions || [], guests: guestCount, guestPositions: safeGuestPositions, note: noteText, avatar_url: avatarUrl, year_of_birth: resolvedBirthYear, club_team: clubTeam || null },
          ]
        }

        const { data: updated, error: updateErr } = await db
          .from('polls')
          .update({ players: updatedPlayers, version: current.version + 1 })
          .eq('id', id)
          .eq('version', current.version)
          .select()
          .maybeSingle()
        if (updateErr) throw updateErr

        // Someone else wrote to this poll in between — retry from a fresh read
        if (!updated) continue

        if (current.status === 'confirmed') {
          // If the player is (or lands) in the active roster, sync them into
          // the existing team split — same side if already on one, otherwise
          // the smaller side — instead of reshuffling everyone else. Skip
          // entirely once teams are locked: no one gets auto-inserted into a
          // locked lineup, that's an explicit admin-only action from here on.
          const nowActive = getActivePlayers(updated)
          const activeEntry = nowActive.find(p => p.name.toLowerCase() === name.trim().toLowerCase())
          if (activeEntry && updated.teams && !updated.teams_locked) {
            const newTeams = syncPlayerInTeams(updated.teams, activeEntry, { squad: !!updated.no_team_split })
            const { data: reteamed } = await db.from('polls')
              .update({ teams: newTeams, version: updated.version + 1 })
              .eq('id', id).select().single()
            return res.status(200).json(reteamed || updated)
          }
          return res.status(200).json(updated)
        }
        const final = await applyPollUpdate(db, updated)
        return res.status(200).json(final)
      }

      return res.status(409).json({ error: 'Poll is busy, please try again' })
    } catch (e) {
      return res.status(500).json({ error: e.message })
    }
  }

  if (req.method === 'DELETE') {
    const { name, pin } = req.body
    if (!name) return res.status(400).json({ error: 'name is required' })

    try {
      const { data: poll, error: fetchErr } = await db.from('polls').select('*').eq('id', id).single()
      if (fetchErr || !poll) return res.status(404).json({ error: 'Poll not found' })
      if (poll.status === 'cancelled') return res.status(400).json({ error: 'This poll has been cancelled' })

      const entry = (poll.players || []).find(p => p.name?.toLowerCase() === name.trim().toLowerCase())
      if (!(await requirePollAccess(db, poll, req, res))) return
      if (!entry) return res.status(404).json({ error: 'You are not in this poll' })

      // Prevent self-removal when teams are locked (tentative players can still leave)
      if (poll.teams_locked && poll.status === 'confirmed' && !entry.tentative) {
        return res.status(403).json({ error: 'Teams are locked — speak to the admin if you can\'t make it' })
      }

      if (entry.playerId) {
        if (!pin) return res.status(400).json({ error: 'PIN is required' })
        const { data: player, error: playerErr } = await db.from('players').select('*').eq('id', entry.playerId).maybeSingle()
        if (playerErr) throw playerErr
        const pinCheck = await checkPlayerPin(db, player, pin)
        if (!pinCheck.ok) return res.status(pinCheck.status).json({ error: pinCheck.error })
      }

      const wasActive = getActivePlayers(poll)
      const wasWaitlist = getWaitlist(poll)
      const updatedPlayers = (poll.players || []).filter(p => p.name?.toLowerCase() !== name.trim().toLowerCase())
      const { data: updated, error } = await db
        .from('polls')
        .update({ players: updatedPlayers, version: poll.version + 1 })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error

      // Notify everyone who moved from the waitlist to active
      try {
        const nowActive = getActivePlayers(updated)
        const movedUp = wasWaitlist.filter(w => w.playerId && nowActive.some(a => a.name === w.name))
        for (const w of movedUp) {
          await sendPushToPlayer(db, w.playerId, {
            title: '⚽ You\'re in!',
            body: `A spot opened up in ${poll.title} — you've moved from the waitlist to active!`,
            url: `/poll/${poll.id}`,
          })
        }
      } catch (e) { console.error('Waitlist push failed:', e.message) }

      // Alert all subscribers when a confirmed active player drops out close to kickoff
      if (poll.status === 'confirmed' && wasActive.some(p => p.name.toLowerCase() === name.trim().toLowerCase())) {
        const gameTime = poll.game_time ? new Date(poll.game_time) : null
        const hoursUntil = gameTime ? (gameTime - new Date()) / (1000 * 60 * 60) : Infinity
        if (hoursUntil < 2) {
          try {
            await sendPushToPollAudience(poll, {
              title: '⚠️ Player dropped out',
              body: `${name.trim()} just dropped out of ${poll.title} — less than 2h to kickoff!`,
              url: `/poll/${poll.id}`,
            })
          } catch (e) { console.error('Dropout alert push failed:', e.message) }
        }
      }

      // For confirmed polls, remove the departed player from their team
      // (and slot in anyone freshly promoted from the waitlist, unless
      // teams are locked) without touching anyone else's assignment.
      if (poll.status === 'confirmed' && poll.teams && wasActive.some(p => p.name.toLowerCase() === name.trim().toLowerCase())) {
        try {
          let newTeams = removePlayerFromTeams(poll.teams, name.trim())
          if (!poll.teams_locked) {
            const nowActive = getActivePlayers(updated)
            const promoted = wasWaitlist.filter(w => nowActive.some(a => a.name === w.name))
            for (const w of promoted) {
              const freshEntry = nowActive.find(a => a.name === w.name)
              if (freshEntry) newTeams = syncPlayerInTeams(newTeams, freshEntry, { squad: !!poll.no_team_split })
            }
          }
          const { data: reteamed, error: teamErr } = await db
            .from('polls')
            .update({ teams: newTeams, version: updated.version + 1 })
            .eq('id', id).select().single()
          if (!teamErr && reteamed) return res.status(200).json(reteamed)
        } catch (e) { console.error('Team update failed:', e.message) }
      }

      return res.status(200).json(updated)
    } catch (e) {
      return res.status(500).json({ error: e.message })
    }
  }

  // PUT /api/poll/[id] — decline a poll ("can't make it")
  if (req.method === 'PUT') {
    const { name, remove } = req.body
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' })

    try {
      const identity = await resolveNameIdentity(db, req, name)
      if (!identity.ok) return res.status(identity.status).json(identity.body)
      const { data: poll, error: fetchErr } = await db.from('polls').select('*').eq('id', id).single()
      if (fetchErr || !poll) return res.status(404).json({ error: 'Poll not found' })
      if (!(await requirePollAccess(db, poll, req, res))) return
      if (poll.status !== 'open') return res.status(400).json({ error: 'Poll is no longer open' })

      const declines = poll.declines || []
      let updated

      if (remove) {
        updated = declines.filter(d => d.toLowerCase() !== name.trim().toLowerCase())
      } else {
        if (declines.some(d => d.toLowerCase() === name.trim().toLowerCase())) {
          return res.status(409).json({ error: 'Already declined' })
        }
        updated = [...declines, name.trim()]
      }

      const { data, error } = await db
        .from('polls')
        .update({ declines: updated, version: poll.version + 1 })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      return res.status(200).json(data)
    } catch (e) {
      return res.status(500).json({ error: e.message })
    }
  }

  res.status(405).end()
}
