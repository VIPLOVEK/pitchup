// GET /api/admin/players — list all player profiles (admin only)
import { supabaseAdmin, isSupabaseConfigured } from '../../../lib/supabase'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()

  if (!process.env.ADMIN_PASSWORD || req.headers.authorization !== `Bearer ${process.env.ADMIN_PASSWORD}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  if (!isSupabaseConfigured()) {
    return res.status(200).json([]) // Return empty roster — DB not set up yet
  }

  try {
    const db = supabaseAdmin()
    const { data: players, error } = await db
      .from('players')
      .select('id, name, phone, year_of_birth, positions, skill_rating, position_skills, avatar_url, auto_join, auto_join_until, blackout_ranges, oppose_group_id, created_at')
      .order('name')
    if (error) throw error

    const { data: confirmedPolls, error: pollsError } = await db
      .from('polls')
      .select('players')
      .eq('status', 'confirmed')
    if (pollsError) throw pollsError

    const gamesPlayed = {} // key: `id:<id>` or `name:<lowercase name>` -> count
    for (const poll of confirmedPolls) {
      for (const p of poll.players || []) {
        const key = p.playerId ? `id:${p.playerId}` : `name:${p.name.toLowerCase()}`
        gamesPlayed[key] = (gamesPlayed[key] || 0) + 1
      }
    }

    let withStats = players.map(p => ({
      ...p,
      gamesPlayed: (gamesPlayed[`id:${p.id}`] || 0) + (gamesPlayed[`name:${p.name.toLowerCase()}`] || 0),
    }))

    // Count no-shows from the no_shows array on each poll
    const { data: allPolls, error: nsErr } = await db
      .from('polls').select('no_shows').not('no_shows', 'is', null)
    if (!nsErr && allPolls) {
      const noShowCount = {}
      for (const poll of allPolls) {
        for (const name of poll.no_shows || []) {
          noShowCount[name.toLowerCase()] = (noShowCount[name.toLowerCase()] || 0) + 1
        }
      }
      withStats = withStats.map(p => ({
        ...p,
        noShows: noShowCount[p.name.toLowerCase()] || 0,
      }))
    }

    return res.status(200).json(withStats)
  } catch (e) {
    return res.status(500).json({ error: e.message })
  }
}
