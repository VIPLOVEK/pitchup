import {
  generateTeams, generateTeamsByAffiliation, expandWithGuests,
  applyGroupOpposition, applyTeamPins,
} from './teams'
import { buildOppositionRules } from './oppositionRules'
import { buildColorBias } from './colorBias'

// Attaches each player's self-reported/admin-set skill_rating (looked up by
// playerId) so generateTeams can balance teams by skill. Entries with no
// profile keep whatever skill/position the poll entry itself carries.
export async function withSkillRatings(db, players) {
  const ids = players.map(p => p.playerId).filter(Boolean)
  if (ids.length === 0) return players

  const { data, error } = await db.from('players').select('id, skill_rating, position_skills').in('id', ids)
  if (error) throw error

  const ratings = Object.fromEntries(data.map(p => [p.id, { skill_rating: p.skill_rating, position_skills: p.position_skills }]))
  return players.map(p => p.playerId && ratings[p.playerId]
    ? { ...p, ...ratings[p.playerId] }
    : p)
}

// The one place a confirmed game's teams are built, so the admin's
// "Confirm game" button and the automatic confirm (cutoff reached or
// roster full) can't drift apart: skill ratings, squad / club-split games,
// White-vs-Colors rotation fairness, opposition rules and admin pins.
export async function buildConfirmedTeams(db, poll, activePlayers) {
  const active = await withSkillRatings(db, activePlayers)
  const expanded = expandWithGuests(active)
  if (poll.no_team_split) return { teamA: expanded, teamB: [] }
  if (poll.split_by_club) return generateTeamsByAffiliation(active)
  const [rules, colorBias] = await Promise.all([buildOppositionRules(db, active), buildColorBias(db)])
  return applyTeamPins(applyGroupOpposition(generateTeams(expanded, { colorBias }), rules), poll.team_pins)
}
