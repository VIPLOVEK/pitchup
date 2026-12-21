// PATCH /api/admin/[id] — close poll, shuffle teams
// DELETE /api/admin/[id] — delete poll
import { supabaseAdmin, isSupabaseConfigured } from '../../../lib/supabase'
import { generateTeams, generateTeamsByAffiliation, pickBestSlot, formatSlot, getActivePlayers, expandWithGuests, getWaitlist, getTotalSpots, removePlayerFromTeams, syncPlayerInTeams, applyGroupOpposition, applyTeamPins, swapSides, remapSlotVotes } from '../../../lib/teams'
import { buildOppositionRules } from '../../../lib/oppositionRules'
import { withSkillRatings, buildConfirmedTeams } from '../../../lib/buildTeams'
import { buildColorBias } from '../../../lib/colorBias'
import { sendWhatsAppAnnouncement } from '../../../lib/whatsapp'
import { sendPushToPollAudience, sendPushToPlayer } from '../../../lib/push'
import { pickTeamNames } from '../../../lib/teamNames'

function isAdmin(req) {
  return !!process.env.ADMIN_PASSWORD && req.headers.authorization === `Bearer ${process.env.ADMIN_PASSWORD}`
}

// Keeps a game's no-show penalties in step with its no_shows list: a penalty
// is created for each newly added no-show, and the open one is withdrawn for
// anyone taken back off the list (a restored player shouldn't keep a penalty
// for a game they did play). Never throws — penalties are secondary.
async function syncNoShowPenalties(db, poll, prevNoShows, nextNoShows) {
  try {
    const prev = new Set(prevNoShows.map(n => n.toLowerCase()))
    const next = new Set(nextNoShows.map(n => n.toLowerCase()))
    const added = nextNoShows.filter(n => !prev.has(n.toLowerCase()))
    const removed = prevNoShows.filter(n => !next.has(n.toLowerCase()))

    if (added.length > 0) {
      const { data: existing } = await db.from('penalties').select('player_name').eq('poll_id', poll.id)
      const alreadyPenalised = new Set((existing || []).map(p => p.player_name.toLowerCase()))
      const playerMap = Object.fromEntries((poll.players || []).map(p => [p.name.toLowerCase(), p]))
      const toInsert = added
        .filter(name => !alreadyPenalised.has(name.toLowerCase()))
        .map(name => ({
          player_id: playerMap[name.toLowerCase()]?.playerId || null,
          player_name: name,
          reason: 'Goalie first half',
          poll_id: poll.id,
          poll_title: poll.title,
          completed: false,
        }))
      if (toInsert.length > 0) await db.from('penalties').insert(toInsert)
    }

    for (const name of removed) {
      await db.from('penalties').delete().eq('poll_id', poll.id).eq('player_name', name).eq('completed', false)
    }
  } catch (e) {
    console.error('Penalty sync failed (non-fatal):', e.message)
  }
}

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Unauthorized' })
  if (!isSupabaseConfigured()) return res.status(503).json({ error: 'Database not configured yet.' })

  const { id } = req.query
  const db = supabaseAdmin()

  if (req.method === 'PATCH') {
    const { action } = req.body
    try {
      let { data: poll } = await db.from('polls').select('*').eq('id', id).single()
      if (!poll) return res.status(404).json({ error: 'Not found' })

      if (action === 'close') {
        if (poll.status !== 'open') return res.status(400).json({ error: 'Only an open poll can be confirmed' })
        const activePlayers = await withSkillRatings(db, getActivePlayers(poll))
        const gameTime = pickBestSlot(activePlayers, poll.slots)
        const gameDate = gameTime ? new Date(gameTime).toISOString().split('T')[0] : null

        // Auto-join: add opted-in players who aren't already in the poll
        let autoJoinedPlayers = []
        try {
          const { data: candidates } = await db
            .from('players')
            .select('id, name, positions, avatar_url, auto_join_until, blackout_ranges')
            .eq('auto_join', true)

          const existingNames = new Set((poll.players || []).map(p => p.name.toLowerCase()))
          const existingIds = new Set((poll.players || []).map(p => p.playerId).filter(Boolean))
          const capacity = poll.max_players - getTotalSpots(poll.players || [])

          const eligible = (candidates || []).filter(p => {
            if (existingNames.has(p.name.toLowerCase()) || existingIds.has(p.id)) return false
            if (p.auto_join_until && p.auto_join_until < gameDate) return false
            return !(p.blackout_ranges || []).some(r => r.from <= gameDate && gameDate <= r.to)
          }).slice(0, Math.max(0, capacity))

          if (eligible.length > 0) {
            const newEntries = eligible.map(p => ({
              name: p.name, slots: [], playerId: p.id,
              positions: p.positions || [], guests: 0, note: null,
              avatar_url: p.avatar_url || null,
            }))
            const updatedPlayers = [...(poll.players || []), ...newEntries]
            await db.from('polls').update({ players: updatedPlayers }).eq('id', id)
            poll = { ...poll, players: updatedPlayers }
            autoJoinedPlayers = eligible
          }
        } catch (e) { console.error('Auto-join failed:', e.message) }

        const refreshedActive = getActivePlayers(poll)
        const teams = await buildConfirmedTeams(db, poll, refreshedActive)
        const { data, error } = await db
          .from('polls').update({ status: 'confirmed', teams, game_time: gameTime, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error

        try {
          await sendWhatsAppAnnouncement({
            poll: { ...poll, players_count: refreshedActive.length },
            teamA: teams.teamA, teamB: teams.teamB, gameTime: formatSlot(gameTime),
          })
        } catch (e) { console.error('WhatsApp failed:', e.message) }

        try {
          await sendPushToPollAudience(data, {
            title: '⚽ Game on!',
            body: `${data.title} is confirmed for ${formatSlot(gameTime)} at ${data.location}.`,
            url: `/poll/${data.id}`,
          })
        } catch (e) { console.error('Push notification failed:', e.message) }

        for (const p of autoJoinedPlayers) {
          try {
            await sendPushToPlayer(db, p.id, {
              title: '⚽ You\'ve been auto-joined!',
              body: `${data.title} · ${formatSlot(gameTime)}. Can't make it? Tap to remove yourself.`,
              url: `/poll/${data.id}`,
            })
          } catch (e) { console.error(`Auto-join push failed for ${p.name}:`, e.message) }
        }

        return res.status(200).json(data)
      }

      if (action === 'reopen') {
        if (poll.status !== 'cancelled') return res.status(400).json({ error: 'Only a cancelled poll can be reopened' })
        // Also switch to "No cutoff — manual close only": a poll usually
        // got cancelled because its cutoff had already passed, and leaving
        // that cutoff in place means the very next page load (anyone's)
        // would immediately re-evaluate and re-cancel it right back. The
        // admin can always set a real cutoff again via Edit details.
        const { data, error } = await db
          .from('polls').update({ status: 'open', cutoff_hours: null, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'unconfirm') {
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Poll is not confirmed' })
        const { data, error } = await db
          .from('polls')
          .update({ status: 'open', cutoff_hours: null, teams: null, game_time: null, score_a: null, score_b: null, goals: [], no_shows: [], teams_locked: false, version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'approve') {
        if (poll.status !== 'pending') return res.status(400).json({ error: 'Poll is not pending' })
        const { data, error } = await db
          .from('polls').update({ status: 'open', version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        try {
          await sendPushToPollAudience(data, {
            title: '⚽ New game poll',
            body: `${data.title} — vote on your preferred time now!`,
            url: `/poll/${data.id}`,
          })
        } catch (e) { console.error('Push failed:', e.message) }
        return res.status(200).json(data)
      }

      if (action === 'reject') {
        const { error } = await db.from('polls').delete().eq('id', id)
        if (error) throw error
        return res.status(200).json({ deleted: true })
      }

      if (action === 'shuffle') {
        if (poll.no_team_split) return res.status(400).json({ error: 'Cannot reshuffle a no-split game' })
        const noShowSet = new Set((poll.no_shows || []).map(n => n.toLowerCase()))
        const active = await withSkillRatings(db, getActivePlayers(poll).filter(p => !noShowSet.has(p.name.toLowerCase())))
        const shuffleOppositionRules = await buildOppositionRules(db, active)
        const shuffleColorBias = await buildColorBias(db)
        const teams = poll.split_by_club
          ? generateTeamsByAffiliation(active)
          : applyTeamPins(applyGroupOpposition(generateTeams(expandWithGuests(active), { colorBias: shuffleColorBias }), shuffleOppositionRules), poll.team_pins)
        const { teamAName, teamBName } = pickTeamNames()
        const { data, error } = await db
          .from('polls').update({ teams, team_a_name: teamAName, team_b_name: teamBName, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'setPin') {
        // Pins (or unpins) a player to a side while the poll is still
        // open, so the auto-balance draft keeps them fixed there on every
        // future regeneration — preview, reshuffle, and the real confirm —
        // while the rest of the team stays auto-managed around them.
        const { name, side } = req.body
        if (!name) return res.status(400).json({ error: 'name is required' })
        if (side !== 'A' && side !== 'B' && side !== null) {
          return res.status(400).json({ error: "side must be 'A', 'B', or null to unpin" })
        }
        const pins = { ...(poll.team_pins || {}) }
        if (side === null) delete pins[name]
        else pins[name] = side
        const { data, error } = await db
          .from('polls').update({ team_pins: pins, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'previewTeams') {
        // Computes what teams would look like right now for an open poll
        // — honoring any pins — without persisting anything, so admin can
        // check the shape and adjust pins before the real confirm.
        if (poll.no_team_split) return res.status(400).json({ error: 'No team preview for a no-split game' })
        const active = await withSkillRatings(db, getActivePlayers(poll))
        const previewOppositionRules = await buildOppositionRules(db, active)
        const previewColorBias = await buildColorBias(db)
        const teams = poll.split_by_club
          ? generateTeamsByAffiliation(active)
          : applyTeamPins(
              applyGroupOpposition(generateTeams(expandWithGuests(active), { colorBias: previewColorBias }), previewOppositionRules),
              poll.team_pins
            )
        return res.status(200).json({ preview: teams })
      }

      if (action === 'swapSides') {
        // Same players and team names, just the other jersey — no re-draw.
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Game must be confirmed first' })
        if (poll.no_team_split) return res.status(400).json({ error: 'No sides to swap in a no-split game' })
        const { data, error } = await db.from('polls')
          .update({ ...swapSides(poll), version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'randomizeNames') {
        const { teamAName, teamBName } = pickTeamNames()
        const { data, error } = await db
          .from('polls').update({ team_a_name: teamAName, team_b_name: teamBName, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'setScore') {
        const { scoreA, scoreB } = req.body
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Game must be confirmed first' })
        if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
          return res.status(400).json({ error: 'Scores must be non-negative numbers' })
        }
        const { data, error } = await db
          .from('polls').update({ score_a: scoreA, score_b: scoreB, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        try {
          const result = scoreA === scoreB ? 'Draw'
            : poll.no_team_split
              ? (scoreA > scoreB ? 'Win!' : 'Loss')
              : (scoreA > scoreB ? '⚪ White wins' : '🎨 Colors wins')
          await sendPushToPollAudience(data, {
            title: `⚽ Final score: ${scoreA} – ${scoreB}`,
            body: `${data.title}: ${result}. Check it out!`,
            url: `/poll/${data.id}`,
          })
        } catch (e) { console.error('Score push failed:', e.message) }
        return res.status(200).json(data)
      }

      if (action === 'setTeams') {
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Game must be confirmed first' })
        const { teamA, teamB, noShows } = req.body
        if (!Array.isArray(teamA) || !Array.isArray(teamB)) return res.status(400).json({ error: 'teamA and teamB are required' })
        const { data, error } = await db
          .from('polls')
          .update({ teams: { teamA, teamB }, no_shows: noShows || [], version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error

        await syncNoShowPenalties(db, poll, poll.no_shows || [], noShows || [])

        return res.status(200).json(data)
      }

      if (action === 'lockTeams') {
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Game must be confirmed first' })
        const { data, error } = await db
          .from('polls')
          .update({ teams_locked: true, version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        try {
          await sendPushToPollAudience(data, {
            title: '🔐 Teams locked!',
            body: `${data.title} — teams are set, see you at ${data.location}!`,
            url: `/poll/${data.id}`,
          })
        } catch (e) { console.error('Lock push failed:', e.message) }
        return res.status(200).json(data)
      }

      if (action === 'unlockTeams') {
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Game must be confirmed first' })
        const { data, error } = await db
          .from('polls')
          .update({ teams_locked: false, version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'updateConfirmedDetails') {
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Poll is not confirmed' })
        const { location, gameTime, minPlayers, maxPlayers } = req.body
        if (!location) return res.status(400).json({ error: 'Location is required' })
        if (minPlayers != null && maxPlayers != null && maxPlayers < minPlayers) {
          return res.status(400).json({ error: 'Max players must be ≥ min players' })
        }
        const updates = { version: poll.version + 1 }
        if (location) updates.location = location
        if (gameTime) updates.game_time = new Date(gameTime).toISOString()
        if (minPlayers != null) updates.min_players = Number(minPlayers)
        if (maxPlayers != null) updates.max_players = Number(maxPlayers)
        const { data, error } = await db.from('polls').update(updates).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'setAutoLock') {
        const { autoLockHours } = req.body
        const val = autoLockHours === null ? null : Number(autoLockHours)
        const { data, error } = await db
          .from('polls').update({ auto_lock_hours: val, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'togglePaid') {
        const { playerName } = req.body
        const { data: pollData, error: fetchErr } = await db.from('polls').select('*').eq('id', id).single()
        if (fetchErr || !pollData) return res.status(404).json({ error: 'Poll not found' })
        const players = (pollData.players || []).map(p =>
          p.name.toLowerCase() === playerName.toLowerCase() ? { ...p, paid: !p.paid } : p
        )
        const { data, error } = await db.from('polls')
          .update({ players, version: pollData.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'updatePlayerEntry') {
        const { name, guests, guestPositions, note, skillRating, positions } = req.body
        if (!name) return res.status(400).json({ error: 'name is required' })
        if (guests !== undefined && (!Number.isInteger(guests) || guests < 0 || guests > 5)) {
          return res.status(400).json({ error: 'guests must be an integer between 0 and 5' })
        }
        if (skillRating !== undefined && skillRating !== null && (!Number.isInteger(skillRating) || skillRating < 1 || skillRating > 5)) {
          return res.status(400).json({ error: 'skillRating must be an integer between 1 and 5' })
        }
        if (positions !== undefined && !Array.isArray(positions)) {
          return res.status(400).json({ error: 'positions must be an array' })
        }
        const { data: pollData, error: fetchErr } = await db.from('polls').select('*').eq('id', id).single()
        if (fetchErr || !pollData) return res.status(404).json({ error: 'Poll not found' })

        const idx = (pollData.players || []).findIndex(p => p.name.toLowerCase() === name.toLowerCase())
        if (idx === -1) return res.status(404).json({ error: 'Player not found in this poll' })

        // Skill/position here are a this-game-only stand-in for players who
        // never created a profile — withSkillRatings() always overwrites
        // from the players table for anyone with a playerId, so setting
        // these for a profiled player would silently do nothing.
        if ((skillRating !== undefined || positions !== undefined) && pollData.players[idx].playerId) {
          return res.status(400).json({ error: 'This player has a profile — edit their skill/position in Roster instead.' })
        }

        const players = [...pollData.players]
        players[idx] = {
          ...players[idx],
          guests: guests !== undefined ? guests : players[idx].guests,
          guestPositions: guestPositions !== undefined ? guestPositions : players[idx].guestPositions,
          note: note !== undefined ? (note?.trim() || null) : players[idx].note,
          skill_rating: skillRating !== undefined ? skillRating : players[idx].skill_rating,
          positions: positions !== undefined ? positions : players[idx].positions,
        }

        // If this player is already on a confirmed team, re-sync their guest
        // chips there too so the roster edit is reflected everywhere.
        let teams = pollData.teams
        if (pollData.status === 'confirmed' && teams) {
          teams = syncPlayerInTeams(teams, players[idx], { squad: !!pollData.no_team_split })
        }

        const { data, error } = await db.from('polls')
          .update({ players, ...(teams ? { teams } : {}), version: pollData.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'setDecline') {
        const { name, declined } = req.body
        if (!name) return res.status(400).json({ error: 'name is required' })
        const declines = poll.declines || []
        const updated = declined
          ? (declines.some(d => d.toLowerCase() === name.toLowerCase()) ? declines : [...declines, name])
          : declines.filter(d => d.toLowerCase() !== name.toLowerCase())
        const { data, error } = await db.from('polls')
          .update({ declines: updated, version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'clearMvpVotes') {
        const { data, error } = await db.from('polls')
          .update({ mvp_votes: [], version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'deleteComment') {
        const { commentIndex } = req.body
        if (typeof commentIndex !== 'number') return res.status(400).json({ error: 'commentIndex required' })
        const comments = [...(poll.comments || [])]
        if (commentIndex < 0 || commentIndex >= comments.length) return res.status(400).json({ error: 'Invalid comment index' })
        comments.splice(commentIndex, 1)
        const { data, error } = await db.from('polls')
          .update({ comments, version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'groundUpdate') {
        const { confirmTentative = [], noShows = [] } = req.body
        const { data: pollData, error: fetchErr } = await db.from('polls').select('*').eq('id', id).single()
        if (fetchErr || !pollData) return res.status(404).json({ error: 'Poll not found' })

        let players = (pollData.players || []).map(p => {
          if (confirmTentative.includes(p.name)) return { ...p, tentative: false }
          return p
        }).filter(p => !noShows.includes(p.name))

        let teams
        if (pollData.status === 'confirmed' && pollData.teams) {
          // Incrementally apply the no-shows/confirmations onto the existing
          // lineup so a manually adjusted team split survives ground-day edits.
          teams = pollData.teams
          noShows.forEach(n => { teams = removePlayerFromTeams(teams, n) })
          // Anyone newly active — a tentative player confirmed, or a waitlisted
          // player promoted into a freed spot — joins the lineup. A promotion
          // is skipped when teams are locked, same as the Remove-player action.
          const wasActive = new Set(getActivePlayers(pollData).map(p => p.name))
          for (const p of getActivePlayers({ ...pollData, players })) {
            if (wasActive.has(p.name)) continue
            if (confirmTentative.includes(p.name) || !pollData.teams_locked) {
              teams = syncPlayerInTeams(teams, p, { squad: !!pollData.no_team_split })
            }
          }
        } else {
          const active = getActivePlayers({ ...pollData, players })
          const groundOppositionRules = await buildOppositionRules(db, active)
          const groundColorBias = await buildColorBias(db)
          teams = pollData.split_by_club
            ? generateTeamsByAffiliation(active)
            : applyTeamPins(applyGroupOpposition(generateTeams(expandWithGuests(active), { colorBias: groundColorBias }), groundOppositionRules), pollData.team_pins)
        }

        // A no-show on game day is recorded (and penalised) like one marked in
        // the team editor, instead of just vanishing from the roster.
        const prevNoShows = pollData.no_shows || []
        const nextNoShows = pollData.status === 'confirmed'
          ? [...prevNoShows, ...noShows.filter(n => !prevNoShows.includes(n))]
          : prevNoShows

        const { data, error } = await db.from('polls')
          .update({ players, teams, no_shows: nextNoShows, version: pollData.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        await syncNoShowPenalties(db, pollData, prevNoShows, nextNoShows)
        return res.status(200).json(data)
      }

      if (action === 'setGoals') {
        const { goals } = req.body
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Game must be confirmed first' })
        if (!Array.isArray(goals)) return res.status(400).json({ error: 'goals must be an array' })
        const { data, error } = await db
          .from('polls').update({ goals, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'setDefensive') {
        const { defensive } = req.body
        if (poll.status !== 'confirmed') return res.status(400).json({ error: 'Game must be confirmed first' })
        if (!Array.isArray(defensive)) return res.status(400).json({ error: 'defensive must be an array' })
        const { data, error } = await db
          .from('polls').update({ defensive, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'setAudience') {
        const { visibility, groupIds } = req.body
        if (poll.status !== 'open') return res.status(400).json({ error: 'Poll is no longer open' })

        const newVisibility = visibility === 'groups' ? 'groups' : 'all'
        if (newVisibility === 'groups' && (!Array.isArray(groupIds) || groupIds.length === 0)) {
          return res.status(400).json({ error: 'Select at least one group' })
        }

        const { data, error } = await db
          .from('polls')
          .update({
            visibility: newVisibility,
            group_ids: newVisibility === 'groups' ? groupIds : [],
            version: poll.version + 1,
          })
          .eq('id', id)
          .select()
          .single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'setTeamNames') {
        const { teamAName, teamBName } = req.body
        if (!teamAName?.trim() || !teamBName?.trim()) return res.status(400).json({ error: 'Both club names are required' })
        const { data, error } = await db
          .from('polls')
          .update({ team_a_name: teamAName.trim(), team_b_name: teamBName.trim(), version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'toggleClubSplit') {
        const { data, error } = await db
          .from('polls')
          .update({ split_by_club: !poll.split_by_club, version: poll.version + 1 })
          .eq('id', id).select().single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'updateDetails') {
        const { title, location, slots, minPlayers, maxPlayers, notes, gameType, opponent, noTeamSplit, cutoffHours, autoLockHours } = req.body
        if (poll.status !== 'open') return res.status(400).json({ error: 'Poll is no longer open' })
        if (!title || !location) return res.status(400).json({ error: 'Title and location are required' })
        if (!Array.isArray(slots) || slots.length === 0) return res.status(400).json({ error: 'At least one time slot is required' })
        if (!Number.isInteger(minPlayers) || !Number.isInteger(maxPlayers) || minPlayers < 2 || maxPlayers < minPlayers) {
          return res.status(400).json({ error: 'Max players must be greater than or equal to min players' })
        }

        const updatedPlayers = remapSlotVotes(poll.players, poll.slots, slots)

        const { data, error } = await db
          .from('polls')
          .update({ title, location, slots, min_players: minPlayers, max_players: maxPlayers, players: updatedPlayers, notes: notes !== undefined ? notes : poll.notes, game_type: ['practice', 'competition', 'watch_party'].includes(gameType) ? gameType : (gameType === 'game' ? 'game' : poll.game_type ?? 'game'), opponent: opponent !== undefined ? (opponent?.trim() || null) : poll.opponent ?? null, no_team_split: noTeamSplit !== undefined ? noTeamSplit === true : poll.no_team_split ?? false, cutoff_hours: cutoffHours === null ? null : ([1, 1.5, 2, 3, 6, 12, 24].includes(Number(cutoffHours)) ? Number(cutoffHours) : poll.cutoff_hours ?? 1.5), auto_lock_hours: autoLockHours !== undefined ? (autoLockHours === null ? null : Number(autoLockHours)) : (poll.auto_lock_hours ?? null), version: poll.version + 1 })
          .eq('id', id)
          .select()
          .single()
        if (error) throw error
        return res.status(200).json(data)
      }

      if (action === 'removePlayer') {
        const { name } = req.body
        if (!name) return res.status(400).json({ error: 'name is required' })

        const wasWaitlist = getWaitlist(poll)
        const updatedPlayers = (poll.players || []).filter(p => p.name !== name)
        const { data: updatedPoll, error } = await db
          .from('polls').update({ players: updatedPlayers, version: poll.version + 1 }).eq('id', id).select().single()
        if (error) throw error

        // Notify everyone who moved from the waitlist to active
        try {
          const nowActive = getActivePlayers(updatedPoll)
          const movedUp = wasWaitlist.filter(w => w.playerId && nowActive.some(a => a.name === w.name))
          for (const w of movedUp) {
            await sendPushToPlayer(db, w.playerId, {
              title: '⚽ You\'re in!',
              body: `A spot opened up in ${poll.title} — you've moved from the waitlist to active!`,
              url: `/poll/${poll.id}`,
            })
          }
        } catch (e) { console.error('Waitlist push failed:', e.message) }

        if (poll.status === 'confirmed' && getActivePlayers(poll).some(p => p.name === name)) {
          const gameTime = poll.game_time ? new Date(poll.game_time) : null
          const hoursUntil = gameTime ? (gameTime - new Date()) / (1000 * 60 * 60) : Infinity
          if (hoursUntil < 2) {
            try {
              await sendPushToPollAudience(poll, {
                title: '⚠️ Player dropped out',
                body: `${name} just dropped out of ${poll.title} — less than 2h to kickoff!`,
                url: `/poll/${poll.id}`,
              })
            } catch (e) { console.error('Dropout alert push failed:', e.message) }
          }
        }

        // For confirmed polls, remove the player from their team (and slot
        // in anyone freshly promoted from the waitlist, unless teams are
        // locked) without touching anyone else's existing team assignment.
        if (poll.status === 'confirmed' && poll.teams && getActivePlayers(poll).some(p => p.name === name)) {
          try {
            let newTeams = removePlayerFromTeams(poll.teams, name)
            if (!poll.teams_locked) {
              const nowActive = getActivePlayers(updatedPoll)
              const promoted = wasWaitlist.filter(w => nowActive.some(a => a.name === w.name))
              for (const w of promoted) {
                const freshEntry = nowActive.find(a => a.name === w.name)
                if (freshEntry) newTeams = syncPlayerInTeams(newTeams, freshEntry, { squad: !!poll.no_team_split })
              }
            }
            const { data: reteamed, error: teamErr } = await db
              .from('polls').update({ teams: newTeams, version: updatedPoll.version + 1 }).eq('id', id).select().single()
            if (!teamErr && reteamed) return res.status(200).json(reteamed)
          } catch (e) { console.error('Team update failed:', e.message) }
        }

        return res.status(200).json(updatedPoll)
      }

      return res.status(400).json({ error: 'Unknown action' })
    } catch (e) {
      return res.status(500).json({ error: e.message })
    }
  }

  if (req.method === 'DELETE') {
    try {
      const { error } = await db.from('polls').delete().eq('id', id)
      if (error) throw error
      return res.status(204).end()
    } catch (e) {
      return res.status(500).json({ error: e.message })
    }
  }

  res.status(405).end()
}
