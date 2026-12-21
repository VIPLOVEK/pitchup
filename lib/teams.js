/**
 * A player entry occupies (1 + guests) spots. Active players are those
 * whose cumulative spot count fits within max_players; the first player
 * whose group would overflow pushes everyone after them to the waitlist.
 * Tentative players are excluded from both active and waitlist counts.
 */
export function getActivePlayers(poll) {
  const max = poll.max_players
  let spots = 0
  const active = []
  for (const p of (poll.players || [])) {
    if (p.tentative) continue
    const need = 1 + (p.guests || 0)
    if (spots + need > max) break
    spots += need
    active.push(p)
  }
  return active
}

export function getWaitlist(poll) {
  const max = poll.max_players
  let spots = 0
  let overflowed = false
  const waitlist = []
  for (const p of (poll.players || [])) {
    if (p.tentative) continue
    if (overflowed) { waitlist.push(p); continue }
    const need = 1 + (p.guests || 0)
    if (spots + need > max) { overflowed = true; waitlist.push(p) }
    else spots += need
  }
  return waitlist
}

export function getTentativePlayers(poll) {
  return (poll.players || []).filter(p => p.tentative)
}

/** Total headcount (players + all guests) for a given player array. */
export function getTotalSpots(players) {
  return players.reduce((sum, p) => sum + 1 + (p.guests || 0), 0)
}

/**
 * Expands a player list so each guest becomes a named synthetic entry.
 * Guests get a neutral baseline skill_rating (not their host's) and use
 * their recorded position (if the host specified one when joining).
 */
export function expandWithGuests(players) {
  const expanded = []
  for (const p of players) {
    expanded.push(p)
    const g = p.guests || 0
    for (let i = 1; i <= g; i++) {
      const guestPos = p.guestPositions?.[i - 1]
      expanded.push({
        name: `${p.name}'s Guest ${i}`,
        isGuest: true,
        positions: guestPos && guestPos !== 'Any' ? [guestPos] : [],
        // Guests get a neutral baseline rating rather than inheriting the
        // host's — a strong regular's casual plus-one isn't necessarily
        // as skilled as they are, and inheriting skewed team balance.
        skill_rating: DEFAULT_SKILL_RATING,
      })
    }
  }
  return expanded
}

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const DEFAULT_SKILL_RATING = 3

/**
 * A player's skill values across their preferred positions, sorted from
 * strongest to weakest (e.g. Forward 4 / Defender 2 -> [4, 2]). Players
 * with no preferred positions ("Any") use their single overall rating.
 */
function skillVector(p) {
  const positions = p.positions || []
  if (positions.length === 0) return [p.skill_rating || DEFAULT_SKILL_RATING]
  const skills = p.position_skills || {}
  return positions
    .map((pos) => skills[pos] || p.skill_rating || DEFAULT_SKILL_RATING)
    .sort((a, b) => b - a)
}

/** A single scalar for team-total balancing: the player's strongest skill. */
function topSkill(p) {
  return skillVector(p)[0]
}

/**
 * Compares two players by their strongest skill; ties are broken by their
 * next-strongest skill, and so on — "strongest feature wins, then the
 * next one".
 */
function compareBySkill(a, b) {
  const va = skillVector(a)
  const vb = skillVector(b)
  const len = Math.max(va.length, vb.length)
  for (let i = 0; i < len; i++) {
    const diff = (vb[i] ?? 0) - (va[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/**
 * Returns the average birth year of players who have year_of_birth set,
 * or null if fewer than 2 players have it (not enough data to show).
 */
export function teamAvgYear(players) {
  const withYear = players.filter(p => p.year_of_birth)
  if (withYear.length < 2) return null
  return Math.round(withYear.reduce((sum, p) => sum + p.year_of_birth, 0) / withYear.length)
}

/**
 * Splits an array of players into two balanced teams. Goalkeepers are
 * spread across teams first (so one team doesn't end up with both), then
 * everyone else is distributed via a snake draft ordered by skill (each
 * player's strongest position rating, tie-broken by their next-strongest)
 * shuffled within each tier so total skill stays roughly even.
 * A final pass swaps players to narrow the average-age gap without
 * degrading skill parity.
 * Pass in players array; get back { teamA, teamB }
 */
export function generateTeams(players, { colorBias } = {}) {
  const isGoalkeeper = (p) => (p.positions || []).includes('Goalkeeper')
  const rating = (p) => topSkill(p)
  const goalkeepers = shuffle(players.filter(isGoalkeeper))
  const others = shuffle(players.filter((p) => !isGoalkeeper(p)))
    .sort(compareBySkill)

  let teamA = []
  let teamB = []
  let teamARating = 0
  let teamBRating = 0

  for (const p of goalkeepers) {
    if (teamA.length <= teamB.length) teamA.push(p)
    else teamB.push(p)
  }

  for (const p of others) {
    let addToA
    if (teamA.length < teamB.length) addToA = true
    else if (teamB.length < teamA.length) addToA = false
    else addToA = teamARating <= teamBRating

    if (addToA) { teamA.push(p); teamARating += rating(p) }
    else { teamB.push(p); teamBRating += rating(p) }
  }

  balancePositions(teamA, teamB)
  balanceAge(teamA, teamB)

  if (shouldSwapForColorBalance(teamA, teamB, colorBias)) [teamA, teamB] = [teamB, teamA]
  return { teamA, teamB }
}

/**
 * Decides which of the two computed groups becomes "teamA" (White) vs
 * "teamB" (Colors). Without rotation history, this is a plain coin flip.
 * With it, the group whose members have collectively spent more games on
 * White gets switched to Colors this time (and vice versa) — so a run of
 * bad luck for a particular cluster of players self-corrects instead of
 * compounding. Falls back to a coin flip on an exact tie (including when
 * none of these players have any history yet).
 */
function shouldSwapForColorBalance(teamA, teamB, colorBias) {
  if (!colorBias) return Math.random() < 0.5
  const imbalanceOf = (team) => team.reduce((sum, p) => sum + (colorBias[(p.name || '').toLowerCase()] || 0), 0)
  const diff = imbalanceOf(teamA) - imbalanceOf(teamB)
  if (diff === 0) return Math.random() < 0.5
  return diff > 0 // teamA's players have been on White more -> swap to Colors
}

/**
 * Post-draft pass: swap players across teams to narrow the average-age gap
 * without worsening skill parity by more than 1 point. Skips goalkeepers
 * and players without a year_of_birth. Repeats until no improvement found.
 */
function balanceAge(teamA, teamB) {
  const avgYear = (team) => {
    const w = team.filter(p => p.year_of_birth)
    if (w.length < 2) return null
    return w.reduce((sum, p) => sum + p.year_of_birth, 0) / w.length
  }
  const isGK = p => (p.positions || []).includes('Goalkeeper')
  const totalSkill = team => team.reduce((s, p) => s + topSkill(p), 0)

  let improved = true
  while (improved) {
    improved = false
    const ya = avgYear(teamA), yb = avgYear(teamB)
    if (!ya || !yb || Math.abs(ya - yb) < 5) break
    const skillA = totalSkill(teamA), skillB = totalSkill(teamB)
    let bestGain = 0, bestI = -1, bestJ = -1
    for (let i = 0; i < teamA.length; i++) {
      if (isGK(teamA[i]) || !teamA[i].year_of_birth) continue
      for (let j = 0; j < teamB.length; j++) {
        if (isGK(teamB[j]) || !teamB[j].year_of_birth) continue
        const newSkillA = skillA - topSkill(teamA[i]) + topSkill(teamB[j])
        const newSkillB = skillB - topSkill(teamB[j]) + topSkill(teamA[i])
        if (Math.abs(newSkillA - newSkillB) > Math.abs(skillA - skillB)) continue
        const wA = teamA.filter(p => p.year_of_birth)
        const wB = teamB.filter(p => p.year_of_birth)
        const sumA = wA.reduce((s, p) => s + p.year_of_birth, 0)
        const sumB = wB.reduce((s, p) => s + p.year_of_birth, 0)
        const newAvgA = (sumA - teamA[i].year_of_birth + teamB[j].year_of_birth) / wA.length
        const newAvgB = (sumB - teamB[j].year_of_birth + teamA[i].year_of_birth) / wB.length
        const before = Math.abs(ya - yb)
        const after = Math.abs(newAvgA - newAvgB)
        if (after < before && before - after > bestGain) {
          bestGain = before - after; bestI = i; bestJ = j
        }
      }
    }
    if (bestI >= 0) { ;[teamA[bestI], teamB[bestJ]] = [teamB[bestJ], teamA[bestI]]; improved = true }
  }
}

/**
 * Post-draft pass: for each field position that's 2+ more on one side,
 * find the closest-skill swap that improves the balance without breaking
 * skill parity (only swaps players within 1 rating point of each other).
 */
function balancePositions(teamA, teamB) {
  for (const pos of ['Defender', 'Midfielder', 'Forward']) {
    const aCount = teamA.filter(p => (p.positions || []).includes(pos)).length
    const bCount = teamB.filter(p => (p.positions || []).includes(pos)).length
    if (Math.abs(aCount - bCount) < 2) continue

    const [rich, poor] = aCount > bCount ? [teamA, teamB] : [teamB, teamA]

    let bestDiff = 2  // only swap if skill diff <= 1
    let bestI = -1, bestJ = -1

    for (let i = 0; i < rich.length; i++) {
      if (!(rich[i].positions || []).includes(pos)) continue
      for (let j = 0; j < poor.length; j++) {
        if ((poor[j].positions || []).includes(pos)) continue
        if ((poor[j].positions || []).includes('Goalkeeper')) continue
        const diff = Math.abs(topSkill(rich[i]) - topSkill(poor[j]))
        if (diff < bestDiff) { bestDiff = diff; bestI = i; bestJ = j }
      }
    }

    if (bestI >= 0 && bestJ >= 0) {
      ;[rich[bestI], poor[bestJ]] = [poor[bestJ], rich[bestI]]
    }
  }
}

/**
 * Given an array of players (each with a `slots` array of slot indices)
 * and the poll's slots array (ISO datetime strings), returns the
 * ISO datetime string of the most-voted slot.
 */
export function pickBestSlot(players, slots, allowedIndices) {
  if (!players.length) return slots[0]
  const allowed = allowedIndices ? new Set(allowedIndices) : null
  const counts = {}
  players.forEach((p) =>
    (p.slots || []).forEach((i) => {
      if (allowed && !allowed.has(i)) return
      counts[i] = (counts[i] || 0) + 1
    })
  )
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
  if (best) return slots[best[0]]
  const fallback = allowed ? [...allowed][0] : 0
  return slots[fallback ?? 0]
}

/**
 * Removes a player (and any of their guests) from an existing team split,
 * without touching anyone else's team assignment. Works for both the
 * two-team split and the single-squad (no_team_split) layout, where teamB
 * is always []. Used to keep a manually adjusted confirmed-game lineup
 * stable when someone drops out, instead of reshuffling everyone.
 */
export function removePlayerFromTeams(teams, name) {
  const key = (name || '').trim().toLowerCase()
  const isTheirs = (p) => p.name.toLowerCase() === key || (p.isGuest && p.name.toLowerCase().startsWith(`${key}'s guest`))
  return {
    teamA: (teams.teamA || []).filter(p => !isTheirs(p)),
    teamB: (teams.teamB || []).filter(p => !isTheirs(p)),
  }
}

/**
 * Adds a player (expanded with any guests) into an existing team split, or
 * updates them in place if already present (e.g. their guest count
 * changed) — preserving whichever side they were already on. A brand-new
 * addition goes on whichever side currently has fewer real players; pass
 * `squad: true` for no-team-split games to always place them in teamA.
 * Preserves everyone else's existing assignment, unlike a full
 * generateTeams() reshuffle.
 */
export function syncPlayerInTeams(teams, player, { squad = false } = {}) {
  const teamA = teams.teamA || []
  const teamB = teams.teamB || []
  const key = (player.name || '').trim().toLowerCase()
  const isTheirs = (p) => p.name.toLowerCase() === key || (p.isGuest && p.name.toLowerCase().startsWith(`${key}'s guest`))
  const expanded = expandWithGuests([player])

  if (teamA.some(isTheirs)) return { teamA: [...teamA.filter(p => !isTheirs(p)), ...expanded], teamB }
  if (teamB.some(isTheirs)) return { teamA, teamB: [...teamB.filter(p => !isTheirs(p)), ...expanded] }
  if (squad) return { teamA: [...teamA, ...expanded], teamB }

  const countReal = (t) => t.filter(p => !p.isGuest).length
  return countReal(teamA) <= countReal(teamB)
    ? { teamA: [...teamA, ...expanded], teamB }
    : { teamA, teamB: [...teamB, ...expanded] }
}

/**
 * Post-draft repair pass for "opposition rules" — a player (and any guest
 * they brought) who should always play together, assigned to whichever
 * team currently has fewer members of a specific group. Used so a strong
 * player + their regular plus-one don't both land on whichever side already
 * has the bulk of a tight-knit friend group, without hard-overriding the
 * skill-balanced draft (which is what made the naive version of this rule
 * worse, not better — see the simulation this was validated against).
 *
 * For each rule, in order:
 *   1. If the player and their guest(s) ended up split across teams,
 *      reunite them — move the smaller side's members over, swapping out
 *      the closest-skill non-goalkeeper opponent to keep headcount/skill
 *      roughly where it was.
 *   2. If the reunited pair is now on the team with MORE of the target
 *      group's (approved) members, look for a swap with the other team
 *      that would flip them to the minority side. Only take it if it
 *      doesn't push the total skill gap beyond the current gap plus
 *      `skillTolerance` — if no such swap exists, leave them as the
 *      balanced draft placed them rather than force a lopsided game.
 *
 * rules: [{ playerName: string, groupMemberNames: Set<string> (lowercased) }]
 */
export function applyGroupOpposition(teams, rules, { skillTolerance = 1 } = {}) {
  let teamA = [...(teams.teamA || [])]
  let teamB = [...(teams.teamB || [])]
  if (!rules || rules.length === 0) return { teamA, teamB }

  const rating = (p) => topSkill(p)
  const totalSkill = (team) => team.reduce((s, p) => s + rating(p), 0)
  const isGoalkeeper = (p) => (p.positions || []).includes('Goalkeeper')

  for (const rule of rules) {
    const key = (rule.playerName || '').trim().toLowerCase()
    if (!key) continue
    const isTheirs = (p) => p.name.toLowerCase() === key || (p.isGuest && p.name.toLowerCase().startsWith(`${key}'s guest`))

    // Step 1: reunite if split across teams.
    const unitOnA = teamA.filter(isTheirs)
    const unitOnB = teamB.filter(isTheirs)
    if (unitOnA.length > 0 && unitOnB.length > 0) {
      const bigIsA = unitOnA.length >= unitOnB.length
      const toMove = bigIsA ? unitOnB : unitOnA
      for (const moving of toMove) {
        const from = bigIsA ? teamB : teamA
        const to = bigIsA ? teamA : teamB
        const fromIdx = from.indexOf(moving)
        if (fromIdx === -1) continue
        let bestI = -1, bestDiff = Infinity
        for (let i = 0; i < to.length; i++) {
          if (isTheirs(to[i]) || isGoalkeeper(to[i])) continue
          const diff = Math.abs(rating(to[i]) - rating(moving))
          if (diff < bestDiff) { bestDiff = diff; bestI = i }
        }
        if (bestI >= 0) {
          const movedOut = to.splice(bestI, 1)[0]
          from.splice(fromIdx, 1)
          to.push(moving)
          from.push(movedOut)
        }
      }
    }

    // Step 2: nudge toward the group-minority side, within skill tolerance.
    const side = teamA.some(isTheirs) ? 'A' : teamB.some(isTheirs) ? 'B' : null
    if (!side) continue
    const hostTeam = side === 'A' ? teamA : teamB
    const otherTeam = side === 'A' ? teamB : teamA
    const countGroup = (team) => team.filter(p => !isTheirs(p) && rule.groupMemberNames.has(p.name.toLowerCase())).length
    const groupOnHost = countGroup(hostTeam)
    const groupOnOther = countGroup(otherTeam)
    if (groupOnHost <= groupOnOther) continue

    const skillGapBefore = Math.abs(totalSkill(teamA) - totalSkill(teamB))
    const unit = hostTeam.filter(isTheirs)
    const unitSkill = unit.reduce((s, p) => s + rating(p), 0)

    let bestSwap = null, bestGapAfter = Infinity
    for (let i = 0; i < otherTeam.length; i++) {
      if (isGoalkeeper(otherTeam[i])) continue
      for (let j = i; j < otherTeam.length; j++) {
        if (j !== i && isGoalkeeper(otherTeam[j])) continue
        const candidates = j === i ? [otherTeam[i]] : [otherTeam[i], otherTeam[j]]
        const candSkill = candidates.reduce((s, p) => s + rating(p), 0)
        const newHostSkill = totalSkill(hostTeam) - unitSkill + candSkill
        const newOtherSkill = totalSkill(otherTeam) - candSkill + unitSkill
        const gapAfter = Math.abs(newHostSkill - newOtherSkill)
        if (gapAfter < bestGapAfter) { bestGapAfter = gapAfter; bestSwap = candidates }
      }
    }

    if (bestSwap && bestGapAfter <= skillGapBefore + skillTolerance) {
      const newHostTeam = hostTeam.filter(p => !isTheirs(p)).concat(bestSwap)
      const newOtherTeam = otherTeam.filter(p => !bestSwap.includes(p)).concat(unit)
      if (side === 'A') { teamA = newHostTeam; teamB = newOtherTeam }
      else { teamB = newHostTeam; teamA = newOtherTeam }
    }
  }

  return { teamA, teamB }
}

/**
 * Post-draft repair pass: forces specific players onto a specific final
 * side ("pins" an admin sets while a poll is still open, via the open-poll
 * team preview), so the auto-balance draft keeps them fixed there on every
 * regeneration — preview, reshuffle, and the real confirm — while the rest
 * of the team stays auto-managed around them. For each pin not already
 * satisfied, swaps the player with the closest-skill non-goalkeeper
 * opponent on their pinned side (same approach as applyGroupOpposition's
 * reunite step), so the pin is honored while disturbing overall balance as
 * little as possible. A pinned player who isn't part of this game's
 * current roster at all is simply skipped.
 *
 * pins: { [player name]: 'A' | 'B' }
 */
export function applyTeamPins(teams, pins) {
  const teamA = [...(teams.teamA || [])]
  const teamB = [...(teams.teamB || [])]
  if (!pins || Object.keys(pins).length === 0) return { teamA, teamB }

  const rating = (p) => topSkill(p)
  const isGoalkeeper = (p) => (p.positions || []).includes('Goalkeeper')

  for (const [name, side] of Object.entries(pins)) {
    if (side !== 'A' && side !== 'B') continue
    const key = (name || '').trim().toLowerCase()
    if (!key) continue
    const isTheirs = (p) => p.name.toLowerCase() === key || (p.isGuest && p.name.toLowerCase().startsWith(`${key}'s guest`))
    const from = side === 'A' ? teamB : teamA
    const to = side === 'A' ? teamA : teamB

    for (const moving of from.filter(isTheirs)) {
      const fromIdx = from.indexOf(moving)
      if (fromIdx === -1) continue // already relocated by an earlier pin's swap

      let bestI = -1, bestDiff = Infinity
      for (let i = 0; i < to.length; i++) {
        if (isTheirs(to[i]) || isGoalkeeper(to[i])) continue
        const diff = Math.abs(rating(to[i]) - rating(moving))
        if (diff < bestDiff) { bestDiff = diff; bestI = i }
      }

      from.splice(fromIdx, 1)
      if (bestI >= 0) {
        const movedOut = to.splice(bestI, 1)[0]
        to.push(moving)
        from.push(movedOut)
      } else {
        // No swap partner available (pinned side empty/all goalkeepers) —
        // honor the pin anyway rather than silently drop an admin's choice.
        to.push(moving)
      }
    }
  }
  return { teamA, teamB }
}

/**
 * Flips which jersey each team wears — same players, same team names — and
 * returns the poll fields that change. Everything stored against a side
 * ('A' = White, 'B' = Colors) flips with it (score, goal credits, pins), or
 * a goal would end up credited to the wrong team.
 */
export function swapSides(poll) {
  const flip = (side) => (side === 'A' ? 'B' : side === 'B' ? 'A' : side)
  return {
    teams: { teamA: poll.teams?.teamB || [], teamB: poll.teams?.teamA || [] },
    goals: (poll.goals || []).map(g => ({ ...g, team: flip(g.team) })),
    team_pins: Object.fromEntries(Object.entries(poll.team_pins || {}).map(([n, side]) => [n, flip(side)])),
    team_a_name: poll.team_b_name,
    team_b_name: poll.team_a_name,
    score_a: poll.score_b ?? null,
    score_b: poll.score_a ?? null,
  }
}

/**
 * When a player renames their profile, everything in a game that refers to
 * them by name has to follow, or their history (goals, MVP votes, past
 * teams) stops matching them. Returns the poll fields that changed, or null
 * if nothing mentions them. Entries that carry a playerId match on that;
 * the rest (goals, votes, no-shows...) can only match on the old name.
 * A guest is named after their host, so "Old's Guest 1" becomes "New's Guest 1".
 */
export function renamePlayerInPoll(poll, playerId, oldName, newName) {
  const oldKey = (oldName || '').trim().toLowerCase()
  const isOld = (n) => typeof n === 'string' && n.trim().toLowerCase() === oldKey
  const guestPrefix = `${oldKey}'s guest`
  const rename = (n) => isOld(n) ? newName : n
  const renameEntry = (p) => {
    if (!p) return p
    if (p.isGuest && typeof p.name === 'string' && p.name.toLowerCase().startsWith(guestPrefix)) {
      return { ...p, name: `${newName}'s Guest${p.name.slice(guestPrefix.length)}` }
    }
    if ((playerId && p.playerId === playerId) || isOld(p.name)) return { ...p, name: newName }
    return p
  }
  const renameNamed = (list, keys) => (list || []).map(x => {
    const copy = { ...x }
    for (const k of keys) if (isOld(copy[k])) copy[k] = newName
    return copy
  })

  const next = {
    players: (poll.players || []).map(p => (playerId && p.playerId === playerId) ? { ...p, name: newName } : p),
    teams: poll.teams ? { ...poll.teams, teamA: (poll.teams.teamA || []).map(renameEntry), teamB: (poll.teams.teamB || []).map(renameEntry) } : poll.teams,
    goals: renameNamed(poll.goals, ['name', 'assist']),
    defensive: renameNamed(poll.defensive, ['name']),
    mvp_votes: renameNamed(poll.mvp_votes, ['voterName', 'votedFor']),
    comments: renameNamed(poll.comments, ['name']),
    no_shows: (poll.no_shows || []).map(rename),
    declines: (poll.declines || []).map(rename),
    team_pins: Object.fromEntries(Object.entries(poll.team_pins || {}).map(([n, side]) => [rename(n), side])),
  }

  const before = {
    players: poll.players || [], teams: poll.teams, goals: poll.goals || [], defensive: poll.defensive || [],
    mvp_votes: poll.mvp_votes || [], comments: poll.comments || [], no_shows: poll.no_shows || [],
    declines: poll.declines || [], team_pins: poll.team_pins || {},
  }
  const changed = {}
  for (const key of Object.keys(next)) {
    if (JSON.stringify(next[key]) !== JSON.stringify(before[key])) changed[key] = next[key]
  }
  return Object.keys(changed).length > 0 ? changed : null
}

/**
 * Remaps each player's slot-vote indices when a poll's time slots are
 * edited. Matches old slot content to its new position by exact ISO
 * string rather than assuming indices are stable — removing or
 * reordering a slot shifts every later index, so a naive "drop indices
 * past the new array length" approach silently reattributes a player's
 * vote to a DIFFERENT time slot instead of dropping it for a
 * truly-removed one. A player's vote for a slot that no longer exists
 * in the new list is dropped; their other votes are kept.
 */
export function remapSlotVotes(players, oldSlots, newSlots) {
  const indexMap = (oldSlots || []).map(oldIso => newSlots.indexOf(oldIso))
  return (players || []).map(p => ({
    ...p,
    slots: [...new Set((p.slots || []).map(i => indexMap[i]).filter(i => i >= 0))],
  }))
}

/**
 * Splits players into teams by their stored club_team field ('A' or 'B').
 * Players without a club_team default to Team A. Guests follow their host.
 */
export function generateTeamsByAffiliation(players) {
  const teamAPlayers = players.filter(p => p.club_team !== 'B')
  const teamBPlayers = players.filter(p => p.club_team === 'B')
  return {
    teamA: expandWithGuests(teamAPlayers),
    teamB: expandWithGuests(teamBPlayers),
  }
}

/**
 * Formats an ISO datetime string as a human-readable slot label,
 * e.g. "Sat, Jun 13, 6:00 PM".
 */
export function formatSlot(iso) {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  })
}
