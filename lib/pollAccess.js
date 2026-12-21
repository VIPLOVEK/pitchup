import { getSessionPlayerId } from './session'

// A game restricted to groups ("private") may only be seen by approved
// members of one of its groups, or by the admin.
export const isPrivatePoll = (poll) => poll?.visibility === 'groups'

export function isAdminRequest(req) {
  return !!process.env.ADMIN_PASSWORD && req?.headers?.authorization === `Bearer ${process.env.ADMIN_PASSWORD}`
}

async function approvedGroupIds(db, playerId) {
  if (!playerId) return []
  const { data } = await db.from('group_members').select('group_id').eq('player_id', playerId).eq('status', 'approved')
  return (data || []).map(r => r.group_id)
}

export function memberCanSee(poll, memberGroupIds) {
  const wanted = poll.group_ids || []
  return wanted.some(id => memberGroupIds.includes(id))
}

/** Whether the person making this request may see this poll. */
export async function canViewPoll(db, poll, req) {
  if (!isPrivatePoll(poll)) return true
  if (isAdminRequest(req)) return true
  const playerId = getSessionPlayerId(req)
  if (!playerId) return false
  return memberCanSee(poll, await approvedGroupIds(db, playerId))
}

/** Drops private polls the requester can't see from a list (home page, games). */
export async function filterVisiblePolls(db, polls, req) {
  if (!polls.some(isPrivatePoll)) return polls
  const memberGroups = await approvedGroupIds(db, getSessionPlayerId(req))
  return polls.filter(p => !isPrivatePoll(p) || memberCanSee(p, memberGroups))
}

/**
 * For API routes: sends a 403 and returns false when the requester may not
 * touch this poll, so a handler can just `if (!(await requirePollAccess(...))) return`.
 */
export async function requirePollAccess(db, poll, req, res) {
  if (await canViewPoll(db, poll, req)) return true
  res.status(403).json({ error: 'This game is private to its group.', code: 'private' })
  return false
}
