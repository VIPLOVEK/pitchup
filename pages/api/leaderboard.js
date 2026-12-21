// GET /api/leaderboard — public win/loss/draw record per player, derived
// from confirmed polls that have a final score recorded.
import { supabaseAdmin, isSupabaseConfigured } from '../../lib/supabase'
import { makePlayerKey } from '../../lib/leaderboard'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  if (!isSupabaseConfigured()) return res.status(200).json([])

  // Optional ?since=ISO8601 to restrict to games after a given date
  const { since } = req.query
  const sinceDate = since ? new Date(since) : null

  try {
    const db = supabaseAdmin()

    const { data: players, error: playersError } = await db
      .from('players')
      .select('id, name, avatar_url')
    if (playersError) throw playersError

    let scoredQuery = db
      .from('polls')
      .select('teams, score_a, score_b, goals, defensive, game_time')
      .eq('status', 'confirmed')
      .not('score_a', 'is', null)
      .not('score_b', 'is', null)
    if (sinceDate) scoredQuery = scoredQuery.gte('game_time', sinceDate.toISOString())
    const { data: polls, error: pollsError } = await scoredQuery
    if (pollsError) throw pollsError

    let allQuery = db
      .from('polls')
      .select('teams, game_time, no_shows')
      .eq('status', 'confirmed')
      .order('game_time', { ascending: false })
    if (sinceDate) allQuery = allQuery.gte('game_time', sinceDate.toISOString())
    const { data: confirmedRows, error: allErr } = await allQuery
    if (allErr) throw allErr
    // A confirmed game that hasn't kicked off yet shouldn't count as one that was skipped
    const nowMs = Date.now()
    const allConfirmed = (confirmedRows || []).filter(p => !p.game_time || new Date(p.game_time).getTime() <= nowMs)

    const records = {} // key -> { name, wins, losses, draws }
    // One row per person even if some of their games recorded a profile id and others only a name
    const keyFor = makePlayerKey(players)
    const record = (p, outcome) => {
      const key = keyFor(p)
      if (!records[key]) records[key] = { name: p.name, wins: 0, losses: 0, draws: 0 }
      records[key][outcome]++
    }

    for (const poll of polls) {
      const { teamA = [], teamB = [] } = poll.teams || {}
      const outcomeA = poll.score_a > poll.score_b ? 'wins' : poll.score_a < poll.score_b ? 'losses' : 'draws'
      const outcomeB = poll.score_a > poll.score_b ? 'losses' : poll.score_a < poll.score_b ? 'wins' : 'draws'
      teamA.filter(p => !p.isGuest).forEach(p => record(p, outcomeA))
      teamB.filter(p => !p.isGuest).forEach(p => record(p, outcomeB))
    }

    const goalCounts = {}
    const assistCounts = {}
    const tackleCounts = {}
    const saveCounts = {}
    for (const poll of polls) {
      ;(poll.goals || []).forEach(g => {
        goalCounts[g.name.toLowerCase()] = (goalCounts[g.name.toLowerCase()] || 0) + 1
        if (g.assist) assistCounts[g.assist.toLowerCase()] = (assistCounts[g.assist.toLowerCase()] || 0) + 1
      })
      ;(poll.defensive || []).forEach(d => {
        const key = d.name.toLowerCase()
        if (d.type === 'tackle') tackleCounts[key] = (tackleCounts[key] || 0) + 1
        else if (d.type === 'save') saveCounts[key] = (saveCounts[key] || 0) + 1
      })
    }

    const committed = {}
    for (const poll of allConfirmed) {
      const { teamA = [], teamB = [] } = poll.teams || {}
      ;[...teamA, ...teamB].filter(p => !p.isGuest).forEach(p => {
        const key = keyFor(p)
        committed[key] = (committed[key] || 0) + 1
      })
    }

    // Compute current attendance streak (consecutive most-recent confirmed games attended).
    const streaks = {}
    for (const key of Object.keys(records)) {
      let streak = 0
      for (const poll of allConfirmed) {
        const { teamA = [], teamB = [] } = poll.teams || {}
        const attended = [...teamA, ...teamB].filter(p => !p.isGuest).some(p => keyFor(p) === key)
        if (attended) streak++
        else break
      }
      streaks[key] = streak
    }

    // Tally no-shows per player for reliability calculation
    const noShowCounts = {}
    for (const poll of allConfirmed) {
      ;(poll.no_shows || []).forEach(name => {
        noShowCounts[name.toLowerCase()] = (noShowCounts[name.toLowerCase()] || 0) + 1
      })
    }

    // Prefer the profile's current name + avatar (in case a player renamed themselves).
    for (const player of players) {
      const key = `id:${player.id}`
      if (records[key]) {
        records[key].name = player.name
        records[key].avatar_url = player.avatar_url || null
      }
    }

    const leaderboard = Object.entries(records)
      .map(([key, r]) => {
        const gamesPlayed = r.wins + r.losses + r.draws
        const gamesCommitted = committed[key] || gamesPlayed
        const noShows = noShowCounts[r.name.toLowerCase()] || 0
        const reliability = gamesPlayed + noShows > 0 ? Math.round((gamesPlayed / (gamesPlayed + noShows)) * 100) : null
        return { ...r, gamesPlayed, gamesCommitted, winPct: gamesPlayed ? r.wins / gamesPlayed : 0, goals: goalCounts[r.name.toLowerCase()] || 0, assists: assistCounts[r.name.toLowerCase()] || 0, tackles: tackleCounts[r.name.toLowerCase()] || 0, saves: saveCounts[r.name.toLowerCase()] || 0, streak: streaks[key] || 0, noShows, reliability }
      })
      .sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.gamesPlayed - a.gamesPlayed)

    return res.status(200).json(leaderboard)
  } catch (e) {
    return res.status(500).json({ error: e.message })
  }
}
