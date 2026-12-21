// One leaderboard row per person. A game remembers a player either by their
// profile id (if they were signed in when they joined) or only by name (if
// they voted before making a profile). Keying on whichever happened to be
// stored split one person into two rows, each with part of their record.
//
// This returns a function mapping a team entry to a single key per person:
//  - an entry whose profile still exists keys on that profile id
//  - an entry with no (or a deleted) profile id keys on the profile that now
//    has that name, if exactly one does
//  - otherwise it keys on the name alone
// Names shared by two profiles are ambiguous, so those are never merged.
export function makePlayerKey(players) {
  const knownIds = new Set((players || []).map(p => p.id))
  const idByName = new Map()
  for (const p of players || []) {
    const name = (p.name || '').trim().toLowerCase()
    idByName.set(name, idByName.has(name) ? null : p.id)
  }

  return (entry) => {
    if (entry.playerId && knownIds.has(entry.playerId)) return `id:${entry.playerId}`
    const name = (entry.name || '').trim().toLowerCase()
    const profileId = idByName.get(name)
    if (profileId) return `id:${profileId}`
    return entry.playerId ? `id:${entry.playerId}` : `name:${name}`
  }
}
