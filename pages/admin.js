import { useState, useEffect, useRef, useMemo } from 'react'
import Link from 'next/link'
import Layout from '../components/Layout'
import { Card, Label, ProgressBar, Btn, Input, Pill, PlayerChip, Toast, CopyBtn, Spinner, WeatherBadge, Avatar } from '../components/UI'
import { colors, radius, groupColorPalette } from '../lib/tokens'
import { getActivePlayers, getWaitlist, getTotalSpots, getTentativePlayers, teamAvgYear, expandWithGuests } from '../lib/teams'
import { LOCATIONS, findLocation } from '../lib/locations'
import { SKILL_LABELS, DEFAULT_SKILL_RATING, POSITIONS } from '../lib/positions'
import PositionHeadToHead from '../components/PositionHeadToHead'

const selectStyle = {
  width: '100%',
  background: colors.pitchMid,
  border: `1px solid ${colors.grass}44`,
  borderRadius: radius.md,
  color: colors.white,
  padding: '10px 12px',
  fontSize: 15,
  outline: 'none',
  marginBottom: 10,
}

const skillSelectStyle = {
  background: colors.pitchMid,
  border: `1.5px solid ${colors.grass}33`,
  color: colors.muted,
  borderRadius: 8,
  padding: '5px 8px',
  fontSize: 13,
  fontWeight: 600,
}

const inputStyle = {
  background: colors.pitchMid,
  border: `1px solid ${colors.grass}44`,
  borderRadius: 6,
  color: colors.white,
  padding: '8px 12px',
  fontSize: 13,
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
}

function CreatePollForm({ onCreated, groups, prefill }) {
  const [title, setTitle] = useState(prefill?.title || 'Weekend Pickup ⚽')
  const [location, setLocation] = useState(() => {
    if (!prefill?.location) return LOCATIONS[0].name
    return LOCATIONS.some(l => l.name === prefill.location) ? prefill.location : 'Other'
  })
  const [customLocation, setCustomLocation] = useState(() =>
    prefill?.location && !LOCATIONS.some(l => l.name === prefill.location) ? prefill.location : ''
  )
  const [slots, setSlots] = useState(['', ''])
  const [minPlayers, setMinPlayers] = useState(prefill?.min_players || 12)
  const [maxPlayers, setMaxPlayers] = useState(prefill?.max_players || 22)
  const [notes, setNotes] = useState(prefill?.notes || '')
  const [gameType, setGameType] = useState(prefill?.game_type || 'game')
  const [opponent, setOpponent] = useState(prefill?.opponent || '')
  const [noTeamSplit, setNoTeamSplit] = useState(prefill?.no_team_split || false)
  const [cutoffHours, setCutoffHours] = useState(prefill != null && 'cutoff_hours' in prefill ? prefill.cutoff_hours : 1.5)
  const [autoLockHours, setAutoLockHours] = useState(prefill?.auto_lock_hours ?? null)
  const [pitchFee, setPitchFee] = useState(prefill?.pitch_fee ? String(prefill.pitch_fee) : '')
  const [splitByClub, setSplitByClub] = useState(prefill?.split_by_club || false)
  const [clubNameA, setClubNameA] = useState(prefill?.team_a_name || '')
  const [clubNameB, setClubNameB] = useState(prefill?.team_b_name || '')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [visibility, setVisibility] = useState(prefill?.visibility || 'all')
  const [selectedGroupIds, setSelectedGroupIds] = useState(prefill?.group_ids || [])

  const toggleGroup = (id) => setSelectedGroupIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])

  const updateSlot = (i, value) => setSlots(s => s.map((v, idx) => idx === i ? value : v))
  const addSlot = () => setSlots(s => [...s, ''])
  const removeSlot = (i) => setSlots(s => s.filter((_, idx) => idx !== i))

  const handleCreate = async () => {
    const filledSlots = slots.filter(Boolean)
    const finalLocation = location === 'Other' ? customLocation.trim() : location
    if (!title || !finalLocation || filledSlots.length === 0 || !password) {
      setError('Fill in all fields including admin password')
      return
    }
    if (minPlayers < 2 || maxPlayers < minPlayers) {
      setError('Max players must be greater than or equal to min players')
      return
    }
    if (visibility === 'groups' && selectedGroupIds.length === 0) {
      setError('Select at least one group')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/polls', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${password}`,
        },
        body: JSON.stringify({
          title,
          location: finalLocation,
          slots: filledSlots.map(s => new Date(s).toISOString()),
          minPlayers,
          maxPlayers,
          visibility,
          groupIds: selectedGroupIds,
          notes: notes || undefined,
          gameType,
          opponent: opponent || undefined,
          noTeamSplit,
          splitByClub,
          clubNameA: splitByClub && clubNameA.trim() ? clubNameA.trim() : undefined,
          clubNameB: splitByClub && clubNameB.trim() ? clubNameB.trim() : undefined,
          cutoffHours,
          autoLockHours: autoLockHours ?? undefined,
          pitchFee: pitchFee ? Number(pitchFee) : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      onCreated(data, password)
      setSlots(['', ''])
      setTitle('Weekend Pickup ⚽')
      setCustomLocation('')
      setNotes('')
      setSplitByClub(false)
      setClubNameA('')
      setClubNameB('')
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card>
      <Label>Create a poll</Label>
      {prefill && (
        <div style={{ background: colors.accent + '18', border: `1px solid ${colors.accent}33`, borderRadius: 8, padding: '8px 12px', marginBottom: 12, fontSize: 13, color: colors.accent }}>
          🔁 Repeating "{prefill.title}" — update the time slots and any settings below.
        </div>
      )}
      <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Game title" />

      <select value={gameType} onChange={e => setGameType(e.target.value)} style={selectStyle}>
        <option value="game">⚽ Regular game</option>
        <option value="practice">🏃 Practice session</option>
        <option value="competition">🏆 Competition</option>
        <option value="watch_party">📺 Watch Party</option>
      </select>
      {gameType !== 'game' && gameType !== 'watch_party' && (
        <Input value={opponent} onChange={e => setOpponent(e.target.value)} placeholder="Opponent team name (optional) — e.g. Yankee FC" />
      )}

      {gameType !== 'watch_party' && (
        <>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: colors.white, padding: '6px 0 10px', cursor: 'pointer' }}>
            <input type="checkbox" checked={noTeamSplit} onChange={e => setNoTeamSplit(e.target.checked)} />
            <span>
              <strong>No team split</strong>
              <span style={{ color: colors.muted, marginLeft: 6 }}>— whole squad plays together (e.g. vs external team)</span>
            </span>
          </label>
          {!noTeamSplit && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
                <input
                  type="checkbox"
                  id="splitByClub"
                  checked={splitByClub}
                  onChange={e => setSplitByClub(e.target.checked)}
                  style={{ width: 16, height: 16, cursor: 'pointer' }}
                />
                <label htmlFor="splitByClub" style={{ color: colors.muted, fontSize: 13, cursor: 'pointer' }}>
                  Split teams by club affiliation (players pick their club when voting)
                </label>
              </div>
              {splitByClub && (
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <input
                    value={clubNameA}
                    onChange={e => setClubNameA(e.target.value)}
                    placeholder="Your club (e.g. Aldie FC)"
                    style={{ ...inputStyle, flex: 1 }}
                  />
                  <input
                    value={clubNameB}
                    onChange={e => setClubNameB(e.target.value)}
                    placeholder="Opponent club (e.g. Pesto Curry)"
                    style={{ ...inputStyle, flex: 1 }}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}

      <select value={location} onChange={e => setLocation(e.target.value)} style={selectStyle}>
        {LOCATIONS.map(l => (
          <option key={l.name} value={l.name}>{l.name} ({l.boot} boots)</option>
        ))}
        <option value="Other">Other...</option>
      </select>
      {location === 'Other' && (
        <Input value={customLocation} onChange={e => setCustomLocation(e.target.value)} placeholder="Location / field name" />
      )}

      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Proposed time slots:</p>
      {slots.map((slot, i) => {
        const slotVenue = location !== 'Other' ? findLocation(location) : null
        return (
          <div key={i}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Input
                type="datetime-local"
                value={slot}
                onChange={e => updateSlot(i, e.target.value)}
                style={{ flex: 1, marginBottom: slot ? 2 : 10 }}
              />
              {slots.length > 1 && (
                <button
                  onClick={() => removeSlot(i)}
                  style={{ background: 'none', border: 'none', color: colors.muted, fontSize: 18, cursor: 'pointer', padding: '0 4px 10px' }}
                >
                  ×
                </button>
              )}
            </div>
            {slot && <div style={{ marginBottom: 10 }}><WeatherBadge lat={slotVenue?.lat} lon={slotVenue?.lon} datetime={new Date(slot).toISOString()} /></div>}
          </div>
        )
      })}
      <div style={{ marginBottom: 14 }}>
        <Btn small variant="ghost" onClick={addSlot}>+ Add another time</Btn>
      </div>

      <textarea
        value={notes}
        onChange={e => setNotes(e.target.value)}
        placeholder="Notes for players (optional) — e.g. 'Bring bibs · Parking on left'"
        rows={2}
        style={{
          width: '100%', background: colors.pitchMid, border: `1px solid ${colors.grass}44`,
          borderRadius: radius.md, color: colors.white, padding: '10px 12px', fontSize: 13,
          outline: 'none', marginBottom: 10, resize: 'vertical', fontFamily: 'inherit',
          boxSizing: 'border-box',
        }}
      />
      <Input
        type="number"
        value={pitchFee}
        onChange={e => setPitchFee(e.target.value)}
        placeholder="Pitch fee total $ (optional — split equally per player)"
        style={{ marginBottom: 10 }}
      />

      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
        <div style={{ flex: 1 }}>
          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Min players</p>
          <Input type="number" value={minPlayers} onChange={e => setMinPlayers(Number(e.target.value))} />
        </div>
        <div style={{ flex: 1 }}>
          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Max players</p>
          <Input type="number" value={maxPlayers} onChange={e => setMaxPlayers(Number(e.target.value))} />
        </div>
      </div>

      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Poll closes before kickoff</p>
      <select value={cutoffHours === null ? 'none' : cutoffHours} onChange={e => setCutoffHours(e.target.value === 'none' ? null : Number(e.target.value))} style={selectStyle}>
        <option value="none">No cutoff — manual close only</option>
        <option value={1}>1 hour before</option>
        <option value={1.5}>1.5 hours before (default)</option>
        <option value={2}>2 hours before</option>
        <option value={3}>3 hours before</option>
        <option value={6}>6 hours before</option>
        <option value={12}>12 hours before</option>
        <option value={24}>24 hours before</option>
      </select>

      <p style={{ color: colors.muted, fontSize: 13, margin: '10px 0 8px' }}>Auto-lock teams before kickoff</p>
      <select value={autoLockHours === null ? 'never' : autoLockHours} onChange={e => setAutoLockHours(e.target.value === 'never' ? null : Number(e.target.value))} style={selectStyle}>
        <option value="never">Never (lock manually)</option>
        <option value={1}>1 hour before</option>
        <option value={2}>2 hours before</option>
        <option value={3}>3 hours before</option>
      </select>

      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Who can join?</p>
      <select value={visibility} onChange={e => setVisibility(e.target.value)} style={selectStyle}>
        <option value="all">Everyone</option>
        <option value="groups">Specific group(s)</option>
      </select>
      {visibility === 'groups' && (
        <div style={{ marginBottom: 14 }}>
          {groups.length === 0 && (
            <p style={{ color: colors.muted, fontSize: 13 }}>No groups yet — create one in the Groups tab first.</p>
          )}
          {groups.map(g => (
            <label key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: colors.white, padding: '4px 0', cursor: 'pointer' }}>
              <input type="checkbox" checked={selectedGroupIds.includes(g.id)} onChange={() => toggleGroup(g.id)} />
              <span style={{ width: 10, height: 10, borderRadius: radius.full, background: g.color || colors.grassLight, flexShrink: 0 }} />
              {g.name}
            </label>
          ))}
        </div>
      )}

      <Input value={password} onChange={e => setPassword(e.target.value)} placeholder="Admin password" type="password" />
      {error && <p style={{ color: colors.danger, fontSize: 13, marginBottom: 10 }}>{error}</p>}
      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 14px' }}>
        {cutoffHours === null
          ? `No automatic cutoff — you'll confirm or cancel the poll manually from the admin panel. Spots beyond ${maxPlayers} go on the waiting list.`
          : `Voting stays open until all ${maxPlayers} spots are filled (instant confirm) or until ${cutoffHours} hour${cutoffHours !== 1 ? 's' : ''} before kickoff — whichever comes first. If fewer than ${minPlayers} players have joined by then, the game is cancelled. Anyone beyond ${maxPlayers} goes on the waiting list.`
        }
      </p>
      <Btn full onClick={handleCreate} disabled={loading}>
        {loading ? 'Creating...' : 'Create poll & get link'}
      </Btn>
    </Card>
  )
}

function PendingPollCard({ poll, password, onAction }) {
  const [loading, setLoading] = useState(null) // 'approve' | 'reject'

  const doAction = async (action) => {
    setLoading(action)
    try {
      const res = await fetch(`/api/admin/${poll.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      onAction(poll.id, action === 'reject' ? null : data)
    } catch (e) {
      alert(e.message)
    } finally {
      setLoading(null)
    }
  }

  const slotDate = poll.slots?.[0] ? new Date(poll.slots[0]) : null
  const slotLabel = slotDate
    ? slotDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) +
      ' · ' + slotDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : null

  const requesterLine = poll.notes?.split('\n').find(l => l.startsWith('Requested by'))

  return (
    <Card style={{ border: '1.5px solid rgba(251,191,36,0.5)', boxShadow: '0 4px 20px rgba(251,191,36,0.08)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24', background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: 20, padding: '2px 10px', letterSpacing: '0.05em' }}>
          PENDING REQUEST
        </span>
      </div>
      <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 2 }}>{poll.title}</div>
      {poll.opponent && <div style={{ fontSize: 13, color: '#fb923c', fontWeight: 700, marginBottom: 2 }}>vs {poll.opponent}</div>}
      <div style={{ color: colors.muted, fontSize: 13, marginBottom: 2 }}>{poll.location}{slotLabel ? ` · ${slotLabel}` : ''}</div>
      {requesterLine && <div style={{ color: colors.muted, fontSize: 13, marginBottom: 8 }}>👤 {requesterLine}</div>}
      {poll.notes && poll.notes.replace(requesterLine || '', '').trim() && (
        <div style={{ fontSize: 13, color: colors.muted, background: 'rgba(255,255,255,0.04)', borderRadius: 6, padding: '6px 10px', marginBottom: 10 }}>
          {poll.notes.replace(requesterLine || '', '').trim()}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button
          onClick={() => doAction('approve')}
          disabled={!!loading}
          style={{ flex: 1, background: '#22c55e', color: '#fff', border: 'none', borderRadius: 8, padding: '10px', fontWeight: 700, fontSize: 15, cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.7 : 1 }}
        >
          {loading === 'approve' ? 'Approving...' : '✅ Approve'}
        </button>
        <button
          onClick={() => doAction('reject')}
          disabled={!!loading}
          style={{ flex: 1, background: 'rgba(239,68,68,0.12)', color: colors.danger, border: `1px solid ${colors.danger}44`, borderRadius: 8, padding: '10px', fontWeight: 700, fontSize: 15, cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.7 : 1 }}
        >
          {loading === 'reject' ? 'Rejecting...' : '✕ Reject'}
        </button>
      </div>
    </Card>
  )
}

function UnvotedPlayers({ poll, password }) {
  const [open, setOpen] = useState(false)
  const [players, setPlayers] = useState(null)
  const [loading, setLoading] = useState(false)

  const toggle = async () => {
    if (players) { setOpen(o => !o); return }
    setLoading(true)
    try {
      const res = await fetch('/api/admin/players', { headers: { authorization: `Bearer ${password}` } })
      if (res.ok) { setPlayers(await res.json()); setOpen(true) }
    } finally { setLoading(false) }
  }

  const votedNames = new Set((poll.players || []).map(p => p.name.toLowerCase()))
  const notVoted = (players || []).filter(p => !votedNames.has(p.name.toLowerCase()))

  return (
    <div style={{ marginTop: 10 }}>
      <button
        onClick={toggle}
        disabled={loading}
        style={{ fontSize: 13, color: colors.muted, background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}
      >
        {loading ? 'Loading…' : open ? '▲ Hide' : `👥 Who hasn't voted?`}
        {players && !open && notVoted.length > 0 && <span style={{ color: colors.danger, marginLeft: 4 }}>{notVoted.length} missing</span>}
      </button>
      {open && players && (
        <div style={{ marginTop: 6 }}>
          {notVoted.length === 0 ? (
            <span style={{ fontSize: 13, color: colors.grassLight }}>✓ All regulars have voted!</span>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {notVoted.map(p => (
                <span key={p.id} style={{ fontSize: 13, background: `${colors.danger}18`, border: `1px solid ${colors.danger}33`, borderRadius: 20, padding: '2px 10px', color: colors.muted }}>
                  {p.name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ManagePlayerEntries({ poll, password, onAction }) {
  const [open, setOpen] = useState(false)
  const [drafts, setDrafts] = useState({}) // name -> { guests, note, skillRating, position }
  const [saving, setSaving] = useState(null)

  const draftFor = (p) => drafts[p.name] ?? {
    guests: p.guests || 0, note: p.note || '',
    skillRating: p.skill_rating ?? '', position: p.positions?.[0] ?? '',
  }

  const save = async (p) => {
    const d = draftFor(p)
    setSaving(p.name)
    try {
      const body = { name: p.name, guests: Number(d.guests) || 0, note: d.note }
      // Skill/position here only mean anything for a player with no
      // profile — for a profiled player the real draft always pulls their
      // skill from the players table, so this field is hidden for them.
      if (!p.playerId) {
        body.skillRating = d.skillRating === '' ? null : Number(d.skillRating)
        body.positions = d.position ? [d.position] : []
      }
      await onAction('updatePlayerEntry', 'PATCH', body)
    } finally {
      setSaving(null)
    }
  }

  const toggleDecline = async (p) => {
    const declined = (poll.declines || []).some(d => d.toLowerCase() === p.name.toLowerCase())
    await onAction('setDecline', 'PATCH', { name: p.name, declined: !declined })
  }

  const players = poll.players || []
  if (players.length === 0) return null

  return (
    <div style={{ marginTop: 10 }}>
      <Btn small variant="ghost" onClick={() => setOpen(o => !o)}>
        {open ? '▲ Hide entries' : '📝 Manage entries (guests, skill, notes)'}
      </Btn>
      {open && (
        <div style={{ marginTop: 8, background: colors.pitchMid, borderRadius: 8, padding: 10 }}>
          {players.map((p, i) => {
            const d = draftFor(p)
            const declined = (poll.declines || []).some(x => x.toLowerCase() === p.name.toLowerCase())
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 0', borderBottom: i < players.length - 1 ? `1px solid ${colors.grass}18` : 'none', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: declined ? colors.muted : colors.white, flex: '1 0 100px', textDecoration: declined ? 'line-through' : 'none' }}>{p.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ fontSize: 11, color: colors.muted }}>Guests</span>
                  <input
                    type="number" min={0} max={5}
                    value={d.guests}
                    onChange={e => setDrafts(prev => ({ ...prev, [p.name]: { ...d, guests: e.target.value } }))}
                    style={{ width: 40, background: colors.pitchCard, border: `1px solid ${colors.grass}33`, borderRadius: 6, color: colors.white, padding: '3px 4px', fontSize: 13 }}
                  />
                </div>
                <input
                  value={d.note}
                  onChange={e => setDrafts(prev => ({ ...prev, [p.name]: { ...d, note: e.target.value } }))}
                  placeholder="Note"
                  style={{ flex: '1 1 100px', background: colors.pitchCard, border: `1px solid ${colors.grass}33`, borderRadius: 6, color: colors.white, padding: '3px 6px', fontSize: 13 }}
                />
                {p.playerId ? (
                  <span style={{ fontSize: 11, color: colors.muted, fontStyle: 'italic' }} title="Has a profile — edit skill/position in Roster">
                    👤 profile
                  </span>
                ) : (
                  <>
                    <select
                      value={d.skillRating}
                      onChange={e => setDrafts(prev => ({ ...prev, [p.name]: { ...d, skillRating: e.target.value } }))}
                      title="Skill for this game (no profile — this is a stand-in rating)"
                      style={{ background: colors.pitchCard, border: `1px solid ${colors.grass}33`, color: d.skillRating ? colors.white : colors.muted, borderRadius: 6, padding: '3px 4px', fontSize: 11 }}
                    >
                      <option value="">No rating</option>
                      {Object.entries(SKILL_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{value} · {label}</option>
                      ))}
                    </select>
                    <select
                      value={d.position}
                      onChange={e => setDrafts(prev => ({ ...prev, [p.name]: { ...d, position: e.target.value } }))}
                      title="Position for this game (no profile)"
                      style={{ background: colors.pitchCard, border: `1px solid ${colors.grass}33`, color: d.position ? colors.white : colors.muted, borderRadius: 6, padding: '3px 4px', fontSize: 11 }}
                    >
                      <option value="">Any</option>
                      {POSITIONS.map(pos => <option key={pos} value={pos}>{pos}</option>)}
                    </select>
                  </>
                )}
                <Btn small variant="ghost" onClick={() => save(p)} disabled={saving === p.name}>
                  {saving === p.name ? '…' : 'Save'}
                </Btn>
                <Btn small variant={declined ? 'danger' : 'ghost'} onClick={() => toggleDecline(p)}>
                  {declined ? 'Declined ✕' : 'Decline'}
                </Btn>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ModeratePanel({ poll, doAction, loading }) {
  const [open, setOpen] = useState(false)
  const mvpVotes = poll.mvp_votes || []
  const comments = poll.comments || []
  const counts = {}
  mvpVotes.forEach(v => { counts[v.votedFor] = (counts[v.votedFor] || 0) + 1 })

  return (
    <div style={{ marginTop: 10 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ fontSize: 13, color: colors.muted, background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}
      >
        {open ? '▲ Hide' : '🛡️ Moderate'} <span style={{ opacity: 0.7 }}>(MVP votes, comments)</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, background: colors.pitchMid, borderRadius: 8, padding: 12 }}>
          {mvpVotes.length > 0 && (
            <div style={{ marginBottom: comments.length > 0 ? 14 : 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: colors.muted, letterSpacing: '0.06em', textTransform: 'uppercase' }}>⭐ MVP votes ({mvpVotes.length})</span>
                <Btn small variant="danger" onClick={() => { if (window.confirm('Clear all MVP votes for this game?')) doAction('clearMvpVotes') }} disabled={loading}>Clear all</Btn>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => (
                  <span key={name} style={{ fontSize: 13, background: 'rgba(245,158,11,0.12)', color: '#f59e0b', borderRadius: 20, padding: '2px 10px' }}>{name} · {n}</span>
                ))}
              </div>
            </div>
          )}
          {comments.length > 0 && (
            <div>
              <span style={{ fontSize: 11, fontWeight: 700, color: colors.muted, letterSpacing: '0.06em', textTransform: 'uppercase' }}>💬 Comments ({comments.length})</span>
              <div style={{ marginTop: 6 }}>
                {comments.map((c, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 6, padding: '5px 0', borderBottom: i < comments.length - 1 ? `1px solid ${colors.grass}18` : 'none' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: colors.white }}>{c.name}</span>
                      <span style={{ fontSize: 13, color: colors.muted, marginLeft: 6 }}>{c.text}</span>
                    </div>
                    <button
                      onClick={() => { if (window.confirm('Delete this comment?')) doAction('deleteComment', 'PATCH', { commentIndex: i }) }}
                      disabled={loading}
                      style={{ background: 'none', border: 'none', color: colors.danger, cursor: 'pointer', fontSize: 15, padding: '0 2px', flexShrink: 0 }}
                    >×</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function PollCard({ poll, password, onAction, onDuplicate, appUrl, groups, teamHistory, showToast }) {
  const [loading, setLoading] = useState(false)
  const [scoreA, setScoreA] = useState(poll.score_a ?? '')
  const [scoreB, setScoreB] = useState(poll.score_b ?? '')
  const [goalPlayer, setGoalPlayer] = useState('')
  const [goalTeam, setGoalTeam] = useState('A')
  const [assistPlayer, setAssistPlayer] = useState('')
  const [defPlayer, setDefPlayer] = useState('')
  const [defType, setDefType] = useState('tackle')
  const [editingAudience, setEditingAudience] = useState(false)
  const [audienceVisibility, setAudienceVisibility] = useState(poll.visibility)
  const [audienceGroupIds, setAudienceGroupIds] = useState(poll.group_ids)
  const [adjustingTeams, setAdjustingTeams] = useState(false)
  const [editTeamA, setEditTeamA] = useState([])
  const [editTeamB, setEditTeamB] = useState([])
  const [previewingTeams, setPreviewingTeams] = useState(false)
  const [previewResult, setPreviewResult] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [editNoShows, setEditNoShows] = useState([])
  const [editingDetails, setEditingDetails] = useState(false)
  const [detailsError, setDetailsError] = useState('')
  const [clubNameAEdit, setClubNameAEdit] = useState(poll.team_a_name || '')
  const [clubNameBEdit, setClubNameBEdit] = useState(poll.team_b_name || '')
  const [editTitle, setEditTitle] = useState(poll.title)
  const [editLocation, setEditLocation] = useState(poll.location)
  const [editMinPlayers, setEditMinPlayers] = useState(poll.min_players)
  const [editMaxPlayers, setEditMaxPlayers] = useState(poll.max_players)
  const [editSlots, setEditSlots] = useState(poll.slots.map(toLocalInputValue))
  const [editNotes, setEditNotes] = useState(poll.notes || '')
  const [editGameType, setEditGameType] = useState(poll.game_type || 'game')
  const [editOpponent, setEditOpponent] = useState(poll.opponent || '')
  const [editNoTeamSplit, setEditNoTeamSplit] = useState(poll.no_team_split || false)
  const [editCutoffHours, setEditCutoffHours] = useState(poll.cutoff_hours !== undefined ? poll.cutoff_hours : 1.5)
  const [editAutoLockHours, setEditAutoLockHours] = useState(poll.auto_lock_hours ?? null)
  const [editingConfirmedDetails, setEditingConfirmedDetails] = useState(false)
  const [editGameTime, setEditGameTime] = useState(poll.game_time ? toLocalInputValue(poll.game_time) : '')
  const [editConfirmedLocation, setEditConfirmedLocation] = useState(() =>
    LOCATIONS.some(l => l.name === poll.location) ? poll.location : 'Other'
  )
  const [editConfirmedCustomLocation, setEditConfirmedCustomLocation] = useState(() =>
    LOCATIONS.some(l => l.name === poll.location) ? '' : (poll.location || '')
  )
  const [editConfirmedMin, setEditConfirmedMin] = useState(poll.min_players)
  const [editConfirmedMax, setEditConfirmedMax] = useState(poll.max_players)
  const noTeamSplit = poll.no_team_split || false
  const isOpen = poll.status === 'open'
  const isConfirmed = poll.status === 'confirmed'
  const isCancelled = poll.status === 'cancelled'
  const shareUrl = `${appUrl}/poll/${poll.id}`
  const active = getActivePlayers(poll)
  const waitlist = getWaitlist(poll)
  const tentatives = getTentativePlayers(poll)

  // Returns true on success, false on failure — so callers can decide
  // whether it's safe to e.g. close an edit panel. A failed save (poll
  // status changed under us, validation error, etc.) is surfaced to the
  // admin instead of silently vanishing, which previously made it look
  // like an edit had succeeded when the server had actually rejected it.
  const doAction = async (action, method = 'PATCH', extra = {}) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/${poll.id}`, {
        method,
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        ...(method === 'PATCH' ? { body: JSON.stringify({ action, ...extra }) } : {}),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error || 'Action failed')
      }
      const data = method === 'DELETE' ? null : await res.json()
      onAction(poll.id, data)
      return true
    } catch (e) {
      console.error(e)
      showToast?.(e.message)
      return false
    } finally {
      setLoading(false)
    }
  }

  // Computes a live "what would teams look like right now" preview for an
  // open poll — including any pins — without persisting anything. Kept
  // separate from doAction since the response isn't a poll object.
  const fetchPreview = async () => {
    setPreviewLoading(true)
    setPreviewError('')
    try {
      const res = await fetch(`/api/admin/${poll.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action: 'previewTeams' }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error || 'Preview failed')
      }
      const data = await res.json()
      setPreviewResult(data.preview)
    } catch (e) {
      setPreviewError(e.message)
    } finally {
      setPreviewLoading(false)
    }
  }

  // Pins/unpins a player to a side; re-fetches the preview afterward so the
  // head-to-head view and the rest of the auto-balanced roster reflect it
  // immediately, without the admin needing a separate refresh tap.
  const setPlayerPin = async (name, side) => {
    const ok = await doAction('setPin', 'PATCH', { name, side })
    if (ok) await fetchPreview()
  }

  const openTeamEditor = () => {
    setEditTeamA([...(poll.teams?.teamA || [])])
    setEditTeamB([...(poll.teams?.teamB || [])])
    setEditNoShows([...(poll.no_shows || [])])
    setAdjustingTeams(true)
  }
  const [removedFrom, setRemovedFrom] = useState({}) // name -> { player, team }
  const markNoShow = (player, team) => {
    if (team === 'A') setEditTeamA(p => p.filter(x => x.name !== player.name))
    else setEditTeamB(p => p.filter(x => x.name !== player.name))
    setEditNoShows(p => p.includes(player.name) ? p : [...p, player.name])
    setRemovedFrom(m => ({ ...m, [player.name]: { player, team } }))
  }
  const removeGuest = (player, team) => {
    if (team === 'A') setEditTeamA(p => p.filter(x => x.name !== player.name))
    else setEditTeamB(p => p.filter(x => x.name !== player.name))
  }
  // Puts a no-show back on the side they were on. A no-show saved in an
  // earlier session is no longer in the teams, so fall back to their entry
  // in the poll, and to Team A only when nothing says otherwise.
  const restorePlayer = (name) => {
    setEditNoShows(p => p.filter(n => n !== name))
    const remembered = removedFrom[name]
    const entry = (poll.players || []).find(p => p.name === name)
    const player = remembered?.player || entry
    if (!player) return
    const team = remembered?.team || 'A'
    const add = list => list.some(x => x.name === name) ? list : [...list, player]
    if (team === 'B') setEditTeamB(add); else setEditTeamA(add)
  }
  const movePlayer = (player, fromTeam) => {
    if (fromTeam === 'A') { setEditTeamA(p => p.filter(x => x.name !== player.name)); setEditTeamB(p => [...p, player]) }
    else { setEditTeamB(p => p.filter(x => x.name !== player.name)); setEditTeamA(p => [...p, player]) }
  }
  const addToTeam = (player, team) => {
    if (team === 'A') setEditTeamA(p => [...p, player])
    else setEditTeamB(p => [...p, player])
  }
  // Admin override for this game only — doesn't touch the player's saved
  // profile position, just what this confirmed game's teams/pitch view use.
  const setPlayerPosition = (player, team, position) => {
    const update = p => p.name === player.name ? { ...p, positions: position ? [position] : [] } : p
    if (team === 'A') setEditTeamA(p => p.map(update))
    else setEditTeamB(p => p.map(update))
  }

  const statusLabel = isConfirmed ? 'Confirmed ✅' : isCancelled ? 'Cancelled ❌' : 'Open 🟢'
  const gameTypeLabel = poll.game_type === 'practice' ? '🏃 Practice' : poll.game_type === 'competition' ? '🏆 Competition' : poll.game_type === 'watch_party' ? '📺 Watch Party' : null
  const statusColor = isConfirmed ? colors.cardGreen : isCancelled ? colors.cardRed : colors.cardYellow
  const pollGroups = poll.visibility === 'groups' ? poll.group_ids.map(id => groups.find(g => g.id === id)).filter(Boolean) : []

  return (
    <Card highlight={isConfirmed} style={pollGroups.length > 0 ? { borderLeft: `4px solid ${pollGroups[0].color || colors.grassLight}` } : {}}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
        <div>
          <Label>{statusLabel}</Label>
          <Link href={`/poll/${poll.id}`} target="_blank" style={{ textDecoration: 'none' }}>
            <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 2, color: colors.white, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {poll.title}
              {gameTypeLabel && <span style={{ fontSize: 11, fontWeight: 700, background: poll.game_type === 'practice' ? 'rgba(251,146,60,0.15)' : poll.game_type === 'watch_party' ? 'rgba(96,165,250,0.15)' : 'rgba(250,204,21,0.15)', color: poll.game_type === 'practice' ? '#fb923c' : poll.game_type === 'watch_party' ? '#60a5fa' : '#facc15', border: `1px solid ${poll.game_type === 'practice' ? 'rgba(251,146,60,0.3)' : poll.game_type === 'watch_party' ? 'rgba(96,165,250,0.3)' : 'rgba(250,204,21,0.3)'}`, borderRadius: 20, padding: '2px 8px' }}>{gameTypeLabel}</span>}
              {(isConfirmed || isCancelled) && <span style={{ color: colors.accent, fontSize: 13, fontWeight: 600 }}>↗ View</span>}
            </div>
          </Link>
          <div style={{ color: colors.muted, fontSize: 13 }}>{poll.location}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
          <Pill color={statusColor}>
            {poll.players.length}/{poll.max_players}
          </Pill>
          {pollGroups.length > 0 && (
            <Pill color={pollGroups[0].color || colors.muted}>
              🔒 {pollGroups.map(g => g.name).join(', ')}
            </Pill>
          )}
        </div>
      </div>

      <ProgressBar value={getTotalSpots(active)} max={poll.min_players} />
      <div style={{ color: colors.muted, fontSize: 13, margin: '4px 0 8px' }}>
        {getTotalSpots(active)} confirmed (need {poll.min_players}+) · {poll.max_players} max
        {(() => { const inTeams = new Set([...(poll.teams?.teamA || []), ...(poll.teams?.teamB || [])].map(p => p.name.toLowerCase())); const wl = waitlist.filter(p => !inTeams.has(p.name.toLowerCase())); return wl.length > 0 ? ` · ${wl.length} waiting` : '' })()}
      </div>

      {isCancelled && (
        <p style={{ color: colors.danger, fontSize: 13, margin: '0 0 8px' }}>
          Not enough players joined by the cutoff — game was cancelled.
        </p>
      )}

      {/* Active players — flat list when open, team split when confirmed */}
      {isConfirmed && poll.teams && !noTeamSplit ? (
        <div style={{ marginTop: 10, display: 'flex', gap: 12 }}>
          {[
            { key: 'A', list: poll.teams.teamA || [], color: colors.teamA, label: poll.team_a_name || 'Team A', emoji: '⚪' },
            { key: 'B', list: poll.teams.teamB || [], color: colors.teamB, label: poll.team_b_name || 'Team B', emoji: '🎨' },
          ].map(({ key, list, color, label, emoji }) => (
            <div key={key} style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 2 }}>
                {emoji} {label} ({list.filter(p => !p.isGuest).length})
              </div>
              {teamAvgYear(list) && <div style={{ fontSize: 11, color: '#ffffff55', marginBottom: 6 }}>Avg age ~{new Date().getFullYear() - teamAvgYear(list)}</div>}
              {list.filter(p => !p.isGuest).map((p, i) => {
                const hist = teamHistory?.[p.name]
                const total = hist ? hist.w + hist.c : 0
                return (
                  <div key={i} style={{ fontSize: 13, color: colors.white, padding: '2px 0', display: 'flex', alignItems: 'baseline', gap: 4 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }}>
                      {p.name}{p.guests ? <span style={{ color: colors.muted, fontSize: 11 }}> +{p.guests}</span> : null}
                    </span>
                    {total > 1 && (
                      <span style={{ fontSize: 11, color: colors.muted, whiteSpace: 'nowrap', flexShrink: 0 }}>
                        {hist.w}w {hist.c}c
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      ) : isConfirmed && noTeamSplit ? (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: colors.grassLight, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
            👥 Squad ({(poll.teams?.teamA || active).filter(p => !p.isGuest).length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap' }}>
            {(poll.teams?.teamA || active).filter(p => !p.isGuest).map((p, i) => (
              <PlayerChip key={i} name={p.name} meta={p.guests ? `+${p.guests} guest${p.guests > 1 ? 's' : ''}` : undefined} />
            ))}
          </div>
        </div>
      ) : (
        <>
          <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap' }}>
            {active.map((p, i) => (
              <PlayerChip
                key={i}
                name={p.name}
                meta={p.guests ? `+${p.guests} guest${p.guests > 1 ? 's' : ''}` : undefined}
                onRemove={isOpen ? () => doAction('removePlayer', 'PATCH', { name: p.name }) : undefined}
              />
            ))}
            {poll.players.length === 0 && (
              <span style={{ color: colors.muted, fontSize: 13 }}>No players yet.</span>
            )}
          </div>
          {isOpen && <UnvotedPlayers poll={poll} password={password} />}
        </>
      )}

      <ManagePlayerEntries poll={poll} password={password} onAction={doAction} />

      {/* Pitch fee tracker */}
      {isConfirmed && poll.pitch_fee && (() => {
        const { teamA: ta = [], teamB: tb = [] } = poll.teams || {}
        const inTeams = new Set([...ta, ...tb].filter(p => !p.isGuest).map(p => p.name.toLowerCase()))
        // Only show players who are actually in the teams (excludes no-shows)
        const feeActive = active.filter(p => inTeams.has(p.name.toLowerCase()))
        const totalHeads = [...ta, ...tb].length // real players + guest bodies
        const perPerson = (poll.pitch_fee / Math.max(1, totalHeads)).toFixed(2)
        const paidCount = feeActive.filter(p => p.paid).length
        return (
          <div style={{ marginTop: 12, background: colors.pitchMid, borderRadius: 8, padding: '10px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted }}>
                💵 Pitch Fee
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: colors.accent }}>
                ${poll.pitch_fee} total · ${perPerson}/person
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {feeActive.map((p, i) => {
                const paid = p.paid === true
                return (
                  <button
                    key={i}
                    onClick={() => doAction('togglePaid', 'PATCH', { playerName: p.name })}
                    disabled={loading}
                    style={{
                      background: paid ? 'rgba(34,197,94,0.15)' : colors.pitchCard,
                      border: `1px solid ${paid ? 'rgba(34,197,94,0.4)' : colors.grass + '33'}`,
                      borderRadius: 20, padding: '4px 10px', fontSize: 13, fontWeight: 600,
                      color: paid ? '#22c55e' : colors.muted, cursor: 'pointer',
                    }}
                  >
                    {paid ? '✓' : '○'} {p.name.split(' ')[0]}
                  </button>
                )
              })}
            </div>
            <div style={{ fontSize: 13, color: colors.muted, marginTop: 8 }}>
              {paidCount}/{totalHeads} paid · ${(paidCount * parseFloat(perPerson)).toFixed(2)} collected
            </div>
          </div>
        )
      })()}

      {/* Waiting list / Standby queue — exclude anyone already added to the teams manually */}
      {(() => {
        const inTeams = new Set([...(poll.teams?.teamA || []), ...(poll.teams?.teamB || [])].map(p => p.name.toLowerCase()))
        const displayWaitlist = waitlist.filter(p => !inTeams.has(p.name.toLowerCase()))
        if (displayWaitlist.length === 0) return null
        return (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: isConfirmed ? colors.cardYellow : colors.muted, marginBottom: 6 }}>
              {isConfirmed ? '🟡 Standby queue' : 'Waiting list'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {displayWaitlist.map((p, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {isConfirmed && (
                    <span style={{ fontSize: 11, fontWeight: 800, color: colors.muted, background: 'rgba(255,255,255,0.06)', borderRadius: 5, padding: '1px 6px', minWidth: 22, textAlign: 'center' }}>#{i + 1}</span>
                  )}
                  <PlayerChip
                    name={p.name}
                    color={colors.cardYellow}
                    meta={p.guests ? `+${p.guests} guest${p.guests > 1 ? 's' : ''}` : undefined}
                    onRemove={isOpen ? () => doAction('removePlayer', 'PATCH', { name: p.name }) : undefined}
                  />
                </div>
              ))}
            </div>
          </div>
        )
      })()}

      {/* Tentative players */}
      {tentatives.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#f59e0b', marginBottom: 6 }}>
            ⚡ Tentative ({tentatives.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {tentatives.map((p, i) => (
              <PlayerChip key={i} name={p.name} color="#f59e0b" />
            ))}
          </div>
        </div>
      )}

      {/* Declines */}
      {isOpen && (poll.declines || []).length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 6 }}>
            Can't make it ({poll.declines.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {poll.declines.map((name, i) => (
              <span key={i} style={{ background: colors.danger + '18', border: `1px solid ${colors.danger}33`, color: colors.muted, borderRadius: 20, padding: '3px 10px', fontSize: 13 }}>
                😕 {name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Open-poll team preview — shows what teams would look like right now
          (including any pins) without confirming anything, so admin can
          spot and fix an imbalance before the real confirm. */}
      {isOpen && previewingTeams && (
        <div style={{ marginTop: 12, background: colors.pitchMid, borderRadius: 10, padding: '12px 12px 8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted }}>
              👀 Preview — not confirmed yet
            </div>
            <Btn small variant="ghost" onClick={fetchPreview} disabled={previewLoading} style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
              🔄 Refresh
            </Btn>
          </div>

          {previewLoading && <p style={{ color: colors.muted, fontSize: 13 }}>Computing preview…</p>}
          {previewError && <p style={{ color: colors.danger, fontSize: 13 }}>{previewError}</p>}

          {previewResult && !previewLoading && (
            <>
              <PositionHeadToHead
                teamA={previewResult.teamA}
                teamB={previewResult.teamB}
                nameA={poll.team_a_name || 'Team A'}
                nameB={poll.team_b_name || 'Team B'}
              />
              <p style={{ fontSize: 11, color: colors.muted, margin: '0 0 8px' }}>
                This is a live preview — nothing is saved until the game is actually confirmed. Pins below are saved now and will be honored whenever teams are generated (preview, reshuffle, or confirm).
              </p>
              <div style={{ fontSize: 11, fontWeight: 700, color: colors.muted, marginBottom: 6 }}>📌 Pin a player to a side</div>
              {expandWithGuests(active.filter(p => !p.tentative)).map((p, i) => {
                const pinned = poll.team_pins?.[p.name]
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', marginLeft: p.isGuest ? 14 : 0 }}>
                    <span style={{ fontSize: 13, color: p.isGuest ? colors.muted : colors.white, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.isGuest ? `↳ ${p.name}` : p.name}
                    </span>
                    {pinned && (
                      <span style={{ fontSize: 11, fontWeight: 700, color: pinned === 'A' ? colors.teamA : colors.teamB, background: 'rgba(255,255,255,0.06)', borderRadius: 10, padding: '1px 7px' }}>
                        📌 {pinned === 'A' ? (poll.team_a_name || 'A') : (poll.team_b_name || 'B')}
                      </span>
                    )}
                    <button
                      onClick={() => setPlayerPin(p.name, 'A')}
                      disabled={loading || pinned === 'A'}
                      style={{ background: 'none', border: `1px solid ${colors.teamA}44`, color: colors.teamA, cursor: pinned === 'A' ? 'default' : 'pointer', fontSize: 11, borderRadius: 4, padding: '1px 6px', opacity: pinned === 'A' ? 0.4 : 1 }}
                    >
                      ⚪ A
                    </button>
                    <button
                      onClick={() => setPlayerPin(p.name, 'B')}
                      disabled={loading || pinned === 'B'}
                      style={{ background: 'none', border: `1px solid ${colors.teamB}44`, color: colors.teamB, cursor: pinned === 'B' ? 'default' : 'pointer', fontSize: 11, borderRadius: 4, padding: '1px 6px', opacity: pinned === 'B' ? 0.4 : 1 }}
                    >
                      🎨 B
                    </button>
                    {pinned && (
                      <button
                        onClick={() => setPlayerPin(p.name, null)}
                        disabled={loading}
                        title="Unpin"
                        style={{ background: 'none', border: 'none', color: colors.danger, cursor: 'pointer', fontSize: 15, padding: '0 2px', lineHeight: 1 }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </div>
      )}

      {/* Team adjuster — lets admin mark no-shows and add walk-ins before entering the score */}
      {isConfirmed && adjustingTeams && (
        <div style={{ marginTop: 12, background: colors.pitchMid, borderRadius: 10, padding: '12px 12px 8px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 10 }}>
            Who actually played?
          </div>

          {/* Live balance stats */}
          {!noTeamSplit && (() => {
            const stats = (list) => {
              const real = list.filter(p => !p.isGuest)
              const avgAge = teamAvgYear(real) ? Math.round(new Date().getFullYear() - teamAvgYear(real)) : null
              const rated = real.filter(p => p.skill_rating != null)
              const avgSkill = rated.length ? (rated.reduce((s, p) => s + p.skill_rating, 0) / rated.length).toFixed(1) : null
              return { count: real.length, avgAge, avgSkill }
            }
            const a = stats(editTeamA), b = stats(editTeamB)
            const balanced = Math.abs(a.count - b.count) <= 1
            return (
              <div style={{ display: 'flex', gap: 2, marginBottom: 12, background: 'rgba(255,255,255,0.04)', borderRadius: 8, overflow: 'hidden' }}>
                {[{ s: a, color: colors.teamA, emoji: '⚪', label: poll.team_a_name || 'Whites' }, { s: b, color: colors.teamB, emoji: '🎨', label: poll.team_b_name || 'Colors' }].map(({ s, color, emoji, label }, idx) => (
                  <div key={idx} style={{ flex: 1, padding: '8px 10px', textAlign: 'center', borderRight: idx === 0 ? '1px solid rgba(255,255,255,0.06)' : 'none' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color, marginBottom: 4 }}>{emoji} {label}</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: balanced ? colors.grassLight : colors.cardYellow }}>{s.count}</div>
                    <div style={{ fontSize: 11, color: colors.muted }}>players</div>
                    {s.avgAge && <div style={{ fontSize: 11, color: colors.muted, marginTop: 3 }}>~{s.avgAge}y avg age</div>}
                    {s.avgSkill && <div style={{ fontSize: 11, color: colors.grassLight, marginTop: 2 }}>⭐ {s.avgSkill} skill</div>}
                  </div>
                ))}
              </div>
            )
          })()}

          {!noTeamSplit && (
            <PositionHeadToHead
              teamA={editTeamA}
              teamB={editTeamB}
              nameA={poll.team_a_name || 'Team A'}
              nameB={poll.team_b_name || 'Team B'}
            />
          )}

          {noTeamSplit ? (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: colors.grassLight, marginBottom: 6 }}>👥 Squad</div>
              {editTeamA.length === 0 && <p style={{ color: colors.muted, fontSize: 13, margin: 0 }}>Empty</p>}
              {editTeamA.map((p, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '2px 0', marginLeft: p.isGuest ? 14 : 0 }}>
                  <span style={{ fontSize: 13, color: p.isGuest ? colors.muted : colors.white, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.isGuest ? `↳ ${p.name}` : p.name}
                  </span>
                  <button onClick={() => p.isGuest ? removeGuest(p, 'A') : markNoShow(p, 'A')} title="Remove" style={{ background: 'none', border: 'none', color: colors.danger, cursor: 'pointer', fontSize: 16, padding: '0 2px', lineHeight: 1, flexShrink: 0 }}>×</button>
                </div>
              ))}
            </div>
          ) : (
          <div style={{ display: 'flex', gap: 12, marginBottom: 10 }}>
            {[
              { team: 'A', list: editTeamA, color: colors.teamA, label: poll.team_a_name || 'Team A', emoji: '⚪' },
              { team: 'B', list: editTeamB, color: colors.teamB, label: poll.team_b_name || 'Team B', emoji: '🎨' },
            ].map(({ team, list, color, label, emoji }) => (
              <div key={team} style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color, marginBottom: 6 }}>{emoji} {label}</div>
                {list.length === 0 && <p style={{ color: colors.muted, fontSize: 13, margin: 0 }}>Empty</p>}
                {list.map((p, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, padding: '4px 0', marginLeft: p.isGuest ? 12 : 0 }}>
                    <span style={{ fontSize: 13, color: p.isGuest ? colors.muted : colors.white, flex: '1 0 100%', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.isGuest ? `↳ ${p.name}` : p.name}
                    </span>
                    {!p.isGuest && (
                      <select
                        value={p.positions?.[0] || ''}
                        onChange={e => setPlayerPosition(p, team, e.target.value)}
                        title="Position for this game (doesn't change their profile)"
                        style={{ background: colors.pitchCard, border: `1px solid ${colors.grass}33`, color: p.positions?.[0] ? colors.white : colors.muted, borderRadius: 4, padding: '1px 3px', fontSize: 11, flexShrink: 0, maxWidth: 58 }}
                      >
                        <option value="">Any</option>
                        {POSITIONS.map(pos => <option key={pos} value={pos}>{pos}</option>)}
                      </select>
                    )}
                    <button onClick={() => movePlayer(p, team)} title={`Move to Team ${team === 'A' ? 'B' : 'A'}`} style={{ background: 'none', border: `1px solid ${colors.grass}33`, color: colors.muted, cursor: 'pointer', fontSize: 11, borderRadius: 4, padding: '1px 5px', flexShrink: 0 }}>
                      {team === 'A' ? '→B' : 'A←'}
                    </button>
                    <button onClick={() => p.isGuest ? removeGuest(p, team) : markNoShow(p, team)} title="Remove" style={{ background: 'none', border: 'none', color: colors.danger, cursor: 'pointer', fontSize: 16, padding: '0 2px', lineHeight: 1, flexShrink: 0 }}>×</button>
                  </div>
                ))}
              </div>
            ))}
          </div>
          )}

          {editNoShows.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 11, color: colors.muted, fontWeight: 700, marginBottom: 4 }}>No-shows — tap to restore</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {editNoShows.map((name, i) => (
                  <button key={i} onClick={() => restorePlayer(name)} style={{ background: colors.danger + '18', border: `1px solid ${colors.danger}33`, color: colors.muted, borderRadius: 16, padding: '3px 10px', fontSize: 13, cursor: 'pointer' }}>
                    🚫 {name} ↩
                  </button>
                ))}
              </div>
            </div>
          )}

          {(() => {
            const inTeams = new Set([...editTeamA, ...editTeamB].map(p => p.name.toLowerCase()))
            const noShowSet = new Set(editNoShows.map(n => n.toLowerCase()))
            const standby = waitlist.filter(p => !inTeams.has(p.name.toLowerCase()) && !noShowSet.has(p.name.toLowerCase()))
            const walkins = (poll.players || []).filter(p => {
              const key = p.name.toLowerCase()
              return !inTeams.has(key) && !noShowSet.has(key) && !standby.some(s => s.name.toLowerCase() === key)
            })
            const AddButtons = ({ p }) => noTeamSplit ? (
              <button onClick={() => addToTeam(p, 'A')} style={{ fontSize: 11, background: colors.grassLight + '22', border: `1px solid ${colors.grassLight}44`, color: colors.grassLight, borderRadius: 6, padding: '2px 8px', cursor: 'pointer' }}>+ Add to squad</button>
            ) : (
              <>
                <button onClick={() => addToTeam(p, 'A')} style={{ fontSize: 11, background: colors.teamA + '22', border: `1px solid ${colors.teamA}44`, color: colors.teamA, borderRadius: 6, padding: '2px 8px', cursor: 'pointer' }}>+⚪ A</button>
                <button onClick={() => addToTeam(p, 'B')} style={{ fontSize: 11, background: colors.teamB + '22', border: `1px solid ${colors.teamB}44`, color: colors.teamB, borderRadius: 6, padding: '2px 8px', cursor: 'pointer' }}>+🎨 B</button>
              </>
            )
            if (standby.length === 0 && walkins.length === 0) return null
            return (
              <div style={{ marginBottom: 10 }}>
                {standby.length > 0 && (
                  <>
                    <div style={{ fontSize: 11, color: colors.cardYellow, fontWeight: 700, marginBottom: 6 }}>🟡 Standby queue — pick in order</div>
                    {standby.map((p, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0' }}>
                        <span style={{ fontSize: 11, fontWeight: 800, color: colors.muted, background: 'rgba(255,255,255,0.06)', borderRadius: 5, padding: '1px 6px', minWidth: 22, textAlign: 'center' }}>#{i + 1}</span>
                        <span style={{ fontSize: 13, color: colors.white, flex: 1 }}>{p.name}{p.guests ? ` +${p.guests}` : ''}</span>
                        <AddButtons p={p} />
                      </div>
                    ))}
                  </>
                )}
                {walkins.length > 0 && (
                  <>
                    <div style={{ fontSize: 11, color: colors.muted, fontWeight: 700, marginBottom: 6, marginTop: standby.length > 0 ? 10 : 0 }}>Add a walk-in</div>
                    {walkins.map((p, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 0' }}>
                        <span style={{ fontSize: 13, color: colors.muted, flex: 1 }}>{p.name}</span>
                        <AddButtons p={p} />
                      </div>
                    ))}
                  </>
                )}
              </div>
            )
          })()}

          <div style={{ display: 'flex', gap: 8 }}>
            <Btn small onClick={async () => { const ok = await doAction('setTeams', 'PATCH', { teamA: editTeamA, teamB: editTeamB, noShows: editNoShows }); if (ok) setAdjustingTeams(false) }} disabled={loading}>Save</Btn>
            <Btn small variant="ghost" onClick={() => setAdjustingTeams(false)} disabled={loading}>Cancel</Btn>
          </div>
        </div>
      )}

      {/* Edit confirmed game details */}
      {isConfirmed && editingConfirmedDetails && (
        <div style={{ marginTop: 12, background: colors.pitchMid, borderRadius: 10, padding: '12px 12px 8px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 10 }}>
            Edit game details
          </div>

          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 6px' }}>Venue</p>
          <select value={editConfirmedLocation} onChange={e => setEditConfirmedLocation(e.target.value)} style={{ ...selectStyle, marginBottom: editConfirmedLocation === 'Other' ? 6 : 10 }}>
            {LOCATIONS.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}
            <option value="Other">Other (custom)</option>
          </select>
          {editConfirmedLocation === 'Other' && (
            <input value={editConfirmedCustomLocation} onChange={e => setEditConfirmedCustomLocation(e.target.value)} placeholder="Enter venue name" style={{ ...inputStyle, marginBottom: 10 }} />
          )}

          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 6px' }}>Kick-off time</p>
          <input type="datetime-local" value={editGameTime} onChange={e => setEditGameTime(e.target.value)} style={{ ...inputStyle, marginBottom: 10 }} />

          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 6px' }}>Player limits</p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, color: colors.muted, marginBottom: 4 }}>Min</div>
              <input type="number" value={editConfirmedMin} onChange={e => setEditConfirmedMin(Number(e.target.value))} min={2} style={{ ...inputStyle }} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, color: colors.muted, marginBottom: 4 }}>Max</div>
              <input type="number" value={editConfirmedMax} onChange={e => setEditConfirmedMax(Number(e.target.value))} min={editConfirmedMin} style={{ ...inputStyle }} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <Btn small onClick={async () => {
              const location = editConfirmedLocation === 'Other' ? editConfirmedCustomLocation.trim() : editConfirmedLocation
              if (!location) return
              if (editConfirmedMax < editConfirmedMin) return
              const ok = await doAction('updateConfirmedDetails', 'PATCH', {
                location,
                gameTime: editGameTime ? new Date(editGameTime).toISOString() : undefined,
                minPlayers: editConfirmedMin,
                maxPlayers: editConfirmedMax,
              })
              if (ok) setEditingConfirmedDetails(false)
            }} disabled={loading}>Save</Btn>
            <Btn small variant="ghost" onClick={() => setEditingConfirmedDetails(false)} disabled={loading}>Cancel</Btn>
          </div>
        </div>
      )}

      {/* Result */}
      {isConfirmed && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 6 }}>
            Result
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Input
              type="number"
              value={scoreA}
              onChange={e => setScoreA(e.target.value)}
              placeholder={noTeamSplit ? 'Us' : 'A'}
              style={{ width: 60, textAlign: 'center', marginBottom: 0 }}
            />
            <span style={{ color: colors.muted, fontSize: 13 }}>{noTeamSplit ? '👥 vs 🆚' : '⚪ vs 🎨'}</span>
            <Input
              type="number"
              value={scoreB}
              onChange={e => setScoreB(e.target.value)}
              placeholder={noTeamSplit ? 'Them' : 'B'}
              style={{ width: 60, textAlign: 'center', marginBottom: 0 }}
            />
            <Btn
              small
              variant="ghost"
              onClick={() => doAction('setScore', 'PATCH', { scoreA: Number(scoreA), scoreB: Number(scoreB) })}
              disabled={loading || scoreA === '' || scoreB === ''}
            >
              Save
            </Btn>
          </div>
        </div>
      )}

      {isConfirmed && poll.score_a != null && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 8 }}>
            ⚽ Goal Scorers
          </div>
          {/* Current goals list */}
          {(poll.goals || []).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
              {(poll.goals || []).map((g, i) => (
                <span key={i} style={{ background: g.team === 'A' ? colors.teamA + '22' : colors.teamB + '22', color: g.team === 'A' ? colors.teamA : colors.teamB, borderRadius: 6, padding: '2px 8px', fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {g.team === 'A' ? '⚪' : '🎨'} {g.name}
                  {g.assist && <span style={{ fontWeight: 400, opacity: 0.8 }}>↗ {g.assist}</span>}
                  <button onClick={() => doAction('setGoals', 'PATCH', { goals: (poll.goals || []).filter((_, j) => j !== i) })} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 13, opacity: 0.7 }}>×</button>
                </span>
              ))}
            </div>
          )}
          {/* Add goal row */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={goalPlayer}
              onChange={e => setGoalPlayer(e.target.value)}
              style={{ flex: 1, minWidth: 90, background: colors.pitchMid, border: `1px solid ${colors.grass}33`, color: goalPlayer ? colors.white : colors.muted, borderRadius: 6, padding: '6px 8px', fontSize: 13 }}
            >
              <option value="">Scorer...</option>
              {[...(poll.teams?.teamA || []), ...(poll.teams?.teamB || [])].filter(p => !p.isGuest).map((p, i) => (
                <option key={i} value={p.name}>{p.name}</option>
              ))}
            </select>
            <select
              value={assistPlayer}
              onChange={e => setAssistPlayer(e.target.value)}
              style={{ flex: 1, minWidth: 90, background: colors.pitchMid, border: `1px solid ${colors.grass}33`, color: assistPlayer ? colors.white : colors.muted, borderRadius: 6, padding: '6px 8px', fontSize: 13 }}
            >
              <option value="">Assist (opt.)</option>
              {[...(poll.teams?.teamA || []), ...(poll.teams?.teamB || [])].filter(p => !p.isGuest && p.name !== goalPlayer).map((p, i) => (
                <option key={i} value={p.name}>{p.name}</option>
              ))}
            </select>
            {!noTeamSplit && (
              <select
                value={goalTeam}
                onChange={e => setGoalTeam(e.target.value)}
                style={{ background: colors.pitchMid, border: `1px solid ${colors.grass}33`, color: colors.white, borderRadius: 6, padding: '6px 8px', fontSize: 13 }}
              >
                <option value="A">⚪ {poll.team_a_name || 'Team A'}</option>
                <option value="B">🎨 {poll.team_b_name || 'Team B'}</option>
              </select>
            )}
            <button
              onClick={() => {
                if (!goalPlayer) return
                const entry = { name: goalPlayer, team: noTeamSplit ? 'A' : goalTeam }
                if (assistPlayer) entry.assist = assistPlayer
                doAction('setGoals', 'PATCH', { goals: [...(poll.goals || []), entry] })
                setGoalPlayer('')
                setAssistPlayer('')
              }}
              disabled={!goalPlayer || loading}
              style={{ background: colors.accent, color: colors.pitch, border: 'none', borderRadius: 6, padding: '6px 12px', fontSize: 13, fontWeight: 700, cursor: goalPlayer ? 'pointer' : 'default', opacity: goalPlayer ? 1 : 0.5 }}
            >
              + Add
            </button>
          </div>
        </div>
      )}

      {/* Tackles & Saves */}
      {isConfirmed && poll.score_a != null && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 8 }}>
            🛡️ Critical Tackles &amp; Saves
          </div>
          {(poll.defensive || []).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
              {(poll.defensive || []).map((d, i) => (
                <span key={i} style={{ background: 'rgba(99,179,237,0.15)', color: '#63b3ed', borderRadius: 6, padding: '2px 8px', fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {d.type === 'save' ? '🧤' : '🦵'} {d.name}
                  <button onClick={() => doAction('setDefensive', 'PATCH', { defensive: (poll.defensive || []).filter((_, j) => j !== i) })} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 13, opacity: 0.7 }}>×</button>
                </span>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={defPlayer}
              onChange={e => setDefPlayer(e.target.value)}
              style={{ flex: 1, minWidth: 100, background: colors.pitchMid, border: `1px solid ${colors.grass}33`, color: defPlayer ? colors.white : colors.muted, borderRadius: 6, padding: '6px 8px', fontSize: 13 }}
            >
              <option value="">Player...</option>
              {[...(poll.teams?.teamA || []), ...(poll.teams?.teamB || [])].filter(p => !p.isGuest).map((p, i) => (
                <option key={i} value={p.name}>{p.name}</option>
              ))}
            </select>
            <select
              value={defType}
              onChange={e => setDefType(e.target.value)}
              style={{ background: colors.pitchMid, border: `1px solid ${colors.grass}33`, color: colors.white, borderRadius: 6, padding: '6px 8px', fontSize: 13 }}
            >
              <option value="tackle">🦵 Critical Tackle</option>
              <option value="save">🧤 Critical Save</option>
            </select>
            <button
              onClick={() => {
                if (!defPlayer) return
                doAction('setDefensive', 'PATCH', { defensive: [...(poll.defensive || []), { name: defPlayer, type: defType }] })
                setDefPlayer('')
              }}
              disabled={!defPlayer || loading}
              style={{ background: '#63b3ed', color: '#0a1628', border: 'none', borderRadius: 6, padding: '6px 12px', fontSize: 13, fontWeight: 700, cursor: defPlayer ? 'pointer' : 'default', opacity: defPlayer ? 1 : 0.5 }}
            >
              + Add
            </button>
          </div>
        </div>
      )}

      {/* MVP votes & comments moderation */}
      {isConfirmed && ((poll.mvp_votes || []).length > 0 || (poll.comments || []).length > 0) && (
        <ModeratePanel poll={poll} doAction={doAction} loading={loading} />
      )}

      {/* Audience editor */}
      {isOpen && editingAudience && (
        <div style={{ marginTop: 12, background: colors.pitchMid, borderRadius: 8, padding: 12 }}>
          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Who can join?</p>
          <select
            value={audienceVisibility}
            onChange={e => setAudienceVisibility(e.target.value)}
            style={selectStyle}
          >
            <option value="all">Everyone</option>
            <option value="groups">Specific group(s)</option>
          </select>
          {audienceVisibility === 'groups' && (
            <div style={{ marginBottom: 10 }}>
              {groups.length === 0 && (
                <p style={{ color: colors.muted, fontSize: 13 }}>No groups yet — create one in the Groups tab first.</p>
              )}
              {groups.map(g => (
                <label key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: colors.white, padding: '4px 0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={audienceGroupIds.includes(g.id)}
                    onChange={() => setAudienceGroupIds(ids => ids.includes(g.id) ? ids.filter(x => x !== g.id) : [...ids, g.id])}
                  />
                  <span style={{ width: 10, height: 10, borderRadius: radius.full, background: g.color || colors.grassLight, flexShrink: 0 }} />
                  {g.name}
                </label>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn
              small
              onClick={async () => {
                const ok = await doAction('setAudience', 'PATCH', { visibility: audienceVisibility, groupIds: audienceGroupIds })
                if (ok) setEditingAudience(false)
              }}
              disabled={loading || (audienceVisibility === 'groups' && audienceGroupIds.length === 0)}
            >
              Save
            </Btn>
            <Btn small variant="ghost" onClick={() => setEditingAudience(false)} disabled={loading}>
              Cancel
            </Btn>
          </div>
        </div>
      )}

      {/* Details editor */}
      {isOpen && editingDetails && (
        <div style={{ marginTop: 12, background: colors.pitchMid, borderRadius: 8, padding: 12 }}>
          <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} placeholder="Game title" />
          <select value={editGameType} onChange={e => setEditGameType(e.target.value)} style={selectStyle}>
            <option value="game">⚽ Regular game</option>
            <option value="practice">🏃 Practice session</option>
            <option value="competition">🏆 Competition</option>
            <option value="watch_party">📺 Watch Party</option>
          </select>
          {editGameType !== 'game' && editGameType !== 'watch_party' && (
            <Input value={editOpponent} onChange={e => setEditOpponent(e.target.value)} placeholder="Opponent team name (optional)" />
          )}

          {editGameType !== 'watch_party' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: colors.white, padding: '4px 0 10px', cursor: 'pointer' }}>
              <input type="checkbox" checked={editNoTeamSplit} onChange={e => setEditNoTeamSplit(e.target.checked)} />
              <span>
                <strong>No team split</strong>
                <span style={{ color: colors.muted, marginLeft: 6 }}>— whole squad plays together</span>
              </span>
            </label>
          )}

          <select value={LOCATIONS.some(l => l.name === editLocation) ? editLocation : 'Other'} onChange={e => setEditLocation(e.target.value === 'Other' ? '' : e.target.value)} style={selectStyle}>
            {LOCATIONS.map(l => (
              <option key={l.name} value={l.name}>{l.name} ({l.boot} boots)</option>
            ))}
            <option value="Other">Other...</option>
          </select>
          {!LOCATIONS.some(l => l.name === editLocation) && (
            <Input value={editLocation} onChange={e => setEditLocation(e.target.value)} placeholder="Location / field name" />
          )}

          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Time slots:</p>
          {editSlots.map((slot, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Input
                type="datetime-local"
                value={slot}
                onChange={e => setEditSlots(s => s.map((v, idx) => idx === i ? e.target.value : v))}
                style={{ flex: 1 }}
              />
              {editSlots.length > 1 && (
                <button
                  onClick={() => setEditSlots(s => s.filter((_, idx) => idx !== i))}
                  style={{ background: 'none', border: 'none', color: colors.muted, fontSize: 18, cursor: 'pointer', padding: '0 4px 10px' }}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          <div style={{ marginBottom: 10 }}>
            <Btn small variant="ghost" onClick={() => setEditSlots(s => [...s, ''])}>+ Add another time</Btn>
          </div>
          {poll.players.length > 0 && (
            <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
              Existing votes are kept. If you remove a time slot, any votes for it are dropped — players keep their other votes.
            </p>
          )}

          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            <div style={{ flex: 1 }}>
              <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Min players</p>
              <Input type="number" value={editMinPlayers} onChange={e => setEditMinPlayers(Number(e.target.value))} />
            </div>
            <div style={{ flex: 1 }}>
              <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Max players</p>
              <Input type="number" value={editMaxPlayers} onChange={e => setEditMaxPlayers(Number(e.target.value))} />
            </div>
          </div>

          <textarea
            value={editNotes}
            onChange={e => setEditNotes(e.target.value)}
            placeholder="Notes for players (optional) — e.g. 'Bring bibs · Parking on left'"
            rows={2}
            style={{
              width: '100%', background: colors.pitchMid, border: `1px solid ${colors.grass}44`,
              borderRadius: radius.md, color: colors.white, padding: '10px 12px', fontSize: 13,
              outline: 'none', marginBottom: 10, resize: 'vertical', fontFamily: 'inherit',
              boxSizing: 'border-box',
            }}
          />

          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Poll closes before kickoff</p>
          <select value={editCutoffHours === null ? 'none' : editCutoffHours} onChange={e => setEditCutoffHours(e.target.value === 'none' ? null : Number(e.target.value))} style={{ ...selectStyle, marginBottom: 10 }}>
            <option value="none">No cutoff — manual close only</option>
            <option value={1}>1 hour before</option>
            <option value={1.5}>1.5 hours before (default)</option>
            <option value={2}>2 hours before</option>
            <option value={3}>3 hours before</option>
            <option value={6}>6 hours before</option>
            <option value={12}>12 hours before</option>
            <option value={24}>24 hours before</option>
          </select>

          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Auto-lock teams before kickoff</p>
          <select value={editAutoLockHours === null ? 'never' : editAutoLockHours} onChange={e => setEditAutoLockHours(e.target.value === 'never' ? null : Number(e.target.value))} style={{ ...selectStyle, marginBottom: 14 }}>
            <option value="never">Never (lock manually)</option>
            <option value={1}>1 hour before</option>
            <option value={2}>2 hours before</option>
            <option value={3}>3 hours before</option>
          </select>

          {detailsError && <p style={{ color: colors.danger, fontSize: 13, marginBottom: 10 }}>{detailsError}</p>}

          <div style={{ display: 'flex', gap: 8 }}>
            <Btn
              small
              onClick={async () => {
                const filledSlots = editSlots.filter(Boolean)
                if (!editTitle || !editLocation || filledSlots.length === 0) {
                  setDetailsError('Fill in all fields')
                  return
                }
                if (editMinPlayers < 2 || editMaxPlayers < editMinPlayers) {
                  setDetailsError('Max players must be greater than or equal to min players')
                  return
                }
                setDetailsError('')
                const ok = await doAction('updateDetails', 'PATCH', {
                  title: editTitle,
                  location: editLocation,
                  slots: filledSlots.map(s => new Date(s).toISOString()),
                  minPlayers: editMinPlayers,
                  maxPlayers: editMaxPlayers,
                  notes: editNotes || undefined,
                  gameType: editGameType,
                  opponent: editOpponent || undefined,
                  noTeamSplit: editNoTeamSplit,
                  cutoffHours: editCutoffHours,
                  autoLockHours: editAutoLockHours,
                })
                if (ok) setEditingDetails(false)
              }}
              disabled={loading}
            >
              Save
            </Btn>
            <Btn small variant="ghost" onClick={() => setEditingDetails(false)} disabled={loading}>
              Cancel
            </Btn>
          </div>
        </div>
      )}

      {/* Actions */}
      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        {isOpen && (
          <Btn small variant="ghost" onClick={() => doAction('close')} disabled={loading}>
            ✅ Confirm game now
          </Btn>
        )}
        {isOpen && !editingDetails && (
          <Btn
            small
            variant="ghost"
            onClick={() => {
              setEditTitle(poll.title)
              setEditLocation(poll.location)
              setEditMinPlayers(poll.min_players)
              setEditMaxPlayers(poll.max_players)
              setEditSlots(poll.slots.map(toLocalInputValue))
              setEditNotes(poll.notes || '')
              setEditGameType(poll.game_type || 'game')
              setEditOpponent(poll.opponent || '')
              setEditNoTeamSplit(poll.no_team_split || false)
              setDetailsError('')
              setEditingDetails(true)
            }}
            disabled={loading}
          >
            ✏️ Edit details
          </Btn>
        )}
        {isOpen && !editingAudience && (
          <Btn
            small
            variant="ghost"
            onClick={() => {
              setAudienceVisibility(poll.visibility)
              setAudienceGroupIds(poll.group_ids)
              setEditingAudience(true)
            }}
            disabled={loading}
          >
            🔒 Edit audience
          </Btn>
        )}
        {isConfirmed && !adjustingTeams && (
          <Btn small variant="ghost" onClick={openTeamEditor} disabled={loading}>
            👥 Adjust who played
          </Btn>
        )}
        {isOpen && !noTeamSplit && (
          <Btn
            small
            variant="ghost"
            onClick={() => {
              const next = !previewingTeams
              setPreviewingTeams(next)
              if (next) fetchPreview()
            }}
            disabled={loading}
          >
            👀 {previewingTeams ? 'Hide' : 'Preview'} teams
          </Btn>
        )}
        {isConfirmed && (
          poll.teams_locked ? (
            <Btn small variant="ghost" onClick={() => doAction('unlockTeams')} disabled={loading}>
              🔓 Unlock teams
            </Btn>
          ) : (
            <Btn small onClick={() => doAction('lockTeams')} disabled={loading}>
              🔐 Lock teams
            </Btn>
          )
        )}
        {isConfirmed && !noTeamSplit && (
          <Btn small variant="ghost" onClick={() => doAction('shuffle')} disabled={loading}>
            🔀 Reshuffle teams
          </Btn>
        )}
        {isConfirmed && !noTeamSplit && (
          <Btn small variant="ghost" onClick={() => doAction('swapSides')} disabled={loading}>
            🔄 Swap jerseys
          </Btn>
        )}
        {!noTeamSplit && (
          <Btn small variant="ghost" onClick={() => doAction('randomizeNames')} disabled={loading}>
            🎲 New team names
          </Btn>
        )}
        {!noTeamSplit && isOpen && (
          <Btn small variant="ghost" onClick={() => doAction('toggleClubSplit')} disabled={loading}>
            {poll.split_by_club ? '🏷️ Club split: ON' : '🏷️ Club split: OFF'}
          </Btn>
        )}
        {poll.split_by_club && (
          <div style={{ display: 'flex', gap: 6, marginTop: 4, width: '100%' }}>
            <input value={clubNameAEdit} onChange={e => setClubNameAEdit(e.target.value)} placeholder="Club A name" style={{ flex: 1, background: colors.pitchMid, border: `1px solid ${colors.grass}44`, borderRadius: 6, color: colors.white, padding: '5px 8px', fontSize: 13 }} />
            <input value={clubNameBEdit} onChange={e => setClubNameBEdit(e.target.value)} placeholder="Club B name" style={{ flex: 1, background: colors.pitchMid, border: `1px solid ${colors.grass}44`, borderRadius: 6, color: colors.white, padding: '5px 8px', fontSize: 13 }} />
            <Btn small onClick={() => doAction('setTeamNames', 'PATCH', { teamAName: clubNameAEdit, teamBName: clubNameBEdit })} disabled={loading || !clubNameAEdit.trim() || !clubNameBEdit.trim()}>Save</Btn>
          </div>
        )}
        {isConfirmed && (
          <Btn small variant="ghost" onClick={() => window.open(`/ground/${poll.id}`, '_blank')} disabled={loading}>
            📍 Ground
          </Btn>
        )}
        {isConfirmed && (
          <Btn small variant="ghost" onClick={() => setEditingConfirmedDetails(v => !v)} disabled={loading}>
            ✏️ Edit game
          </Btn>
        )}
        {isConfirmed && (
          <Btn small variant="ghost" onClick={async () => {
            if (!confirm('Revert this confirmed game back to open? Teams and game time will be cleared.')) return
            doAction('unconfirm')
          }} disabled={loading}>
            ↩️ Unconfirm
          </Btn>
        )}
        {isConfirmed && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 11, color: colors.muted, whiteSpace: 'nowrap' }}>🔒 Auto-lock:</span>
            <select
              value={editAutoLockHours === null ? 'never' : editAutoLockHours}
              onChange={e => {
                const val = e.target.value === 'never' ? null : Number(e.target.value)
                setEditAutoLockHours(val)
                doAction('setAutoLock', 'PATCH', { autoLockHours: val })
              }}
              disabled={loading}
              style={{ background: colors.pitchMid, border: `1px solid ${colors.grass}33`, borderRadius: 6, color: colors.white, padding: '4px 8px', fontSize: 13, outline: 'none' }}
            >
              <option value="never">Never</option>
              <option value={1}>1h before</option>
              <option value={2}>2h before</option>
              <option value={3}>3h before</option>
            </select>
          </div>
        )}
        {isCancelled && (
          <Btn small variant="ghost" onClick={async () => {
            const ok = await doAction('reopen')
            if (ok) showToast?.('Poll reopened — set to "No cutoff" so it won\'t immediately expire again. Edit details to set a real cutoff if you want one.')
          }} disabled={loading}>
            ♻️ Reopen poll
          </Btn>
        )}
        <Btn small variant="ghost" onClick={() => onDuplicate(poll)} disabled={loading}>
          🔁 Repeat
        </Btn>
        <Btn small variant="danger" onClick={() => doAction(null, 'DELETE')} disabled={loading}>
          Delete
        </Btn>
      </div>

      {/* Share link */}
      <div style={{
        marginTop: 14,
        background: colors.pitchMid,
        borderRadius: 8,
        padding: '8px 12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      }}>
        <span style={{ fontSize: 13, color: colors.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          🔗 {shareUrl}
        </span>
        <CopyBtn text={shareUrl} label="Copy link" />
      </div>
    </Card>
  )
}

function RosterTab({ password, showToast }) {
  const [players, setPlayers] = useState(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [positionFilter, setPositionFilter] = useState('all')
  const [skillFilter, setSkillFilter] = useState('all')
  const [sortBy, setSortBy] = useState('games')
  const [groups, setGroups] = useState([])

  useEffect(() => {
    fetch('/api/admin/players', { headers: { authorization: `Bearer ${password}` } })
      .then(res => res.ok ? res.json() : Promise.reject(new Error('Failed to load roster')))
      .then(setPlayers)
      .catch(e => setError(e.message))
    fetch('/api/admin/groups', { headers: { authorization: `Bearer ${password}` } })
      .then(res => res.ok ? res.json() : [])
      .then(setGroups)
      .catch(() => {})
  }, [password])

  const resetPin = async (player) => {
    if (!window.confirm(`Reset ${player.name}'s PIN? You'll get a temporary PIN to give them.`)) return
    try {
      const res = await fetch(`/api/admin/players/${player.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action: 'resetPin' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      // A prompt keeps the PIN on screen (a toast vanishes) and lets it be copied
      window.prompt(`Temporary PIN for ${player.name} — give it to them, and ask them to change it in their profile:`, data.tempPin)
      showToast(`${player.name}'s PIN was reset.`)
    } catch (e) {
      showToast(e.message)
    }
  }

  const deletePlayer = async (player) => {
    if (!window.confirm(`Delete ${player.name}'s profile? This removes their saved profile and group memberships. This can't be undone.`)) return
    try {
      const res = await fetch(`/api/admin/players/${player.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${password}` },
      })
      if (!res.ok) throw new Error('Failed to delete player')
      setPlayers(ps => ps.filter(p => p.id !== player.id))
      showToast('Player deleted.')
    } catch (e) {
      showToast(e.message)
    }
  }

  const setSkillRating = async (player, skillRating) => {
    try {
      const res = await fetch(`/api/admin/players/${player.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action: 'setSkillRating', skillRating }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPlayers(ps => ps.map(p => p.id === player.id ? { ...p, skill_rating: data.skill_rating } : p))
      showToast(`${player.name}'s skill updated ✓`)
    } catch (e) {
      showToast(e.message)
    }
  }

  const setPositionSkill = async (player, position, skillRating) => {
    try {
      const res = await fetch(`/api/admin/players/${player.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action: 'setPositionSkill', position, skillRating }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPlayers(ps => ps.map(p => p.id === player.id ? { ...p, skill_rating: data.skill_rating, position_skills: data.position_skills } : p))
      showToast(`${player.name} · ${position} skill updated ✓`)
    } catch (e) {
      showToast(e.message)
    }
  }

  const setAutoJoin = async (player, autoJoin) => {
    try {
      const res = await fetch(`/api/admin/players/${player.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action: 'setAutoJoin', autoJoin }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPlayers(ps => ps.map(p => p.id === player.id ? { ...p, auto_join: data.auto_join } : p))
      showToast(`${player.name}'s auto-join turned ${autoJoin ? 'on' : 'off'} ✓`)
    } catch (e) {
      showToast(e.message)
    }
  }

  const togglePosition = async (player, position) => {
    const current = player.positions || []
    const positions = current.includes(position)
      ? current.filter(p => p !== position)
      : [...current, position]
    try {
      const res = await fetch(`/api/admin/players/${player.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action: 'setPositions', positions }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPlayers(ps => ps.map(p => p.id === player.id ? { ...p, positions: data.positions, position_skills: data.position_skills, skill_rating: data.skill_rating } : p))
      showToast(`${player.name}'s positions updated ✓`)
    } catch (e) {
      showToast(e.message)
    }
  }

  if (error) return <Card><p style={{ color: colors.danger, fontSize: 13 }}>{error}</p></Card>
  if (players === null) return <Card><Spinner label="Loading roster..." /></Card>

  if (players.length === 0) {
    return (
      <Card>
        <div style={{ textAlign: 'center', color: colors.muted, padding: '20px 0', fontSize: 15 }}>
          No players have signed up yet. Share the <Link href="/profile" style={{ color: colors.accent }}>profile link</Link> with the group.
        </div>
      </Card>
    )
  }

  // When filtering by a specific position, rank/filter by that position's
  // skill rather than the player's overall rating — a player can be
  // "Advanced" at Forward but only "Average" at Midfielder.
  const effectiveSkill = (p) => {
    if (positionFilter !== 'all' && p.position_skills?.[positionFilter] != null) return p.position_skills[positionFilter]
    return p.skill_rating || DEFAULT_SKILL_RATING
  }

  let filtered = players
  if (positionFilter !== 'all') filtered = filtered.filter(p => (p.positions || []).includes(positionFilter))
  if (skillFilter !== 'all') filtered = filtered.filter(p => effectiveSkill(p) === Number(skillFilter))

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === 'skill') return effectiveSkill(b) - effectiveSkill(a)
    if (sortBy === 'name') return a.name.localeCompare(b.name)
    return b.gamesPlayed - a.gamesPlayed
  })
  const q = search.trim().toLowerCase()
  const visible = q ? sorted.filter(p => p.name.toLowerCase().includes(q) || p.phone?.includes(q)) : sorted

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2, gap: 10 }}>
        <Label style={{ margin: 0 }}>{players.length} player{players.length === 1 ? '' : 's'}</Label>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by name…"
          style={{
            background: colors.pitchMid, border: `1px solid ${colors.grass}44`,
            borderRadius: 8, color: colors.white, padding: '6px 10px',
            fontSize: 13, outline: 'none', width: 160,
          }}
        />
      </div>
      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
        ⚡ {players.filter(p => p.auto_join).length} player{players.filter(p => p.auto_join).length === 1 ? '' : 's'} have auto-join on — they're added automatically when a game confirms.
      </p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <select value={positionFilter} onChange={e => setPositionFilter(e.target.value)} style={skillSelectStyle}>
          <option value="all">All positions</option>
          {POSITIONS.map(pos => <option key={pos} value={pos}>{pos}</option>)}
        </select>
        <select value={skillFilter} onChange={e => setSkillFilter(e.target.value)} style={skillSelectStyle}>
          <option value="all">All levels</option>
          {Object.entries(SKILL_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{value} · {label}</option>
          ))}
        </select>
        <select value={sortBy} onChange={e => setSortBy(e.target.value)} style={skillSelectStyle}>
          <option value="games">Sort: Games played</option>
          <option value="skill">Sort: Skill{positionFilter !== 'all' ? ` (${positionFilter})` : ''}</option>
          <option value="name">Sort: Name</option>
        </select>
        {(positionFilter !== 'all' || skillFilter !== 'all') && (
          <button
            onClick={() => { setPositionFilter('all'); setSkillFilter('all') }}
            style={{ fontSize: 13, color: colors.muted, background: 'transparent', border: 'none', cursor: 'pointer' }}
          >
            ✕ Clear filters
          </button>
        )}
      </div>
      {visible.length === 0 && q && (
        <p style={{ color: colors.muted, fontSize: 13, textAlign: 'center', padding: '12px 0' }}>No players match "{search}"</p>
      )}
      {visible.length === 0 && !q && (positionFilter !== 'all' || skillFilter !== 'all') && (
        <p style={{ color: colors.muted, fontSize: 13, textAlign: 'center', padding: '12px 0' }}>No players match this filter.</p>
      )}
      {visible.map(p => (
        <div key={p.id} style={{ borderBottom: `1px solid ${colors.grass}22` }}>
        <div
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
            flexWrap: 'wrap', padding: '10px 0', gap: 10,
          }}
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <Avatar name={p.name} src={p.avatar_url} size={32} />
            <div>
            <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
              {p.name}
              {p.auto_join && (
                <span title={p.auto_join_until ? `Auto-join until ${p.auto_join_until}` : 'Auto-join on'} style={{ fontSize: 11, fontWeight: 800, color: colors.accent, background: colors.accent + '22', borderRadius: 4, padding: '1px 5px' }}>
                  ⚡ AUTO-JOIN
                </span>
              )}
            </div>
            {p.phone && <div style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>📱 {p.phone}</div>}
            <div style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
              ⚽ {p.gamesPlayed} game{p.gamesPlayed === 1 ? '' : 's'} played
              {p.noShows > 0 && (
                <span style={{ fontSize: 11, color: colors.danger, marginLeft: 6 }}>
                  {p.noShows} no-show{p.noShows > 1 ? 's' : ''}
                </span>
              )}
            </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
            {/* Position toggles */}
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {POSITIONS.map(pos => {
                const active = (p.positions || []).includes(pos)
                const posLabel = pos === 'Goalkeeper' ? 'GK' : pos === 'Defender' ? 'DEF' : pos === 'Midfielder' ? 'MID' : 'FWD'
                return (
                  <button
                    key={pos}
                    onClick={() => togglePosition(p, pos)}
                    title={pos}
                    style={{
                      fontSize: 11, fontWeight: 700, borderRadius: 6, padding: '2px 7px', cursor: 'pointer', border: 'none',
                      background: active ? colors.grassLight + '33' : 'rgba(255,255,255,0.06)',
                      color: active ? colors.grassLight : colors.muted,
                      outline: active ? `1px solid ${colors.grassLight}55` : '1px solid transparent',
                    }}
                  >{posLabel}</button>
                )
              })}
            </div>
            {/* Skill rating per position */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {p.positions?.length
                ? p.positions.map(pos => (
                  <div key={pos} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 11, color: colors.muted }}>{pos === 'Goalkeeper' ? 'GK' : pos === 'Defender' ? 'DEF' : pos === 'Midfielder' ? 'MID' : 'FWD'}</span>
                    <select
                      value={p.position_skills?.[pos] || DEFAULT_SKILL_RATING}
                      onChange={e => setPositionSkill(p, pos, Number(e.target.value))}
                      style={skillSelectStyle}
                    >
                      {Object.entries(SKILL_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{value} · {label}</option>
                      ))}
                    </select>
                  </div>
                ))
                : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 11, color: colors.muted }}>Any</span>
                    <select
                      value={p.skill_rating || DEFAULT_SKILL_RATING}
                      onChange={e => setSkillRating(p, Number(e.target.value))}
                      style={skillSelectStyle}
                    >
                      {Object.entries(SKILL_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{value} · {label}</option>
                      ))}
                    </select>
                  </div>
                )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <Btn small variant="ghost" onClick={() => setEditingId(id => id === p.id ? null : p.id)}>
                {editingId === p.id ? 'Close' : '✏️ Edit profile'}
              </Btn>
              <Btn small variant="ghost" onClick={() => setAutoJoin(p, !p.auto_join)}>
                {p.auto_join ? '⚡ Turn off auto-join' : 'Turn on auto-join'}
              </Btn>
              <Btn small variant="ghost" onClick={() => resetPin(p)}>Reset PIN</Btn>
              <Btn small variant="danger" onClick={() => deletePlayer(p)}>Delete</Btn>
            </div>
          </div>
        </div>
        {editingId === p.id && (
          <PlayerEditPanel
            player={p}
            password={password}
            showToast={showToast}
            groups={groups}
            onSaved={updated => setPlayers(ps => ps.map(x => x.id === p.id ? { ...x, ...updated } : x))}
          />
        )}
        </div>
      ))}
    </Card>
  )
}

function PlayerEditPanel({ player, password, showToast, groups, onSaved }) {
  const [name, setName] = useState(player.name)
  const [phone, setPhone] = useState(player.phone || '')
  const [yearOfBirth, setYearOfBirth] = useState(player.year_of_birth || '')
  const [autoJoinUntil, setAutoJoinUntil] = useState(player.auto_join_until || '')
  const [blackoutRanges, setBlackoutRanges] = useState(player.blackout_ranges || [])
  const [newFrom, setNewFrom] = useState('')
  const [newTo, setNewTo] = useState('')
  const [newPin, setNewPin] = useState('')
  const [saving, setSaving] = useState(false)
  const [opposeGroupId, setOpposeGroupId] = useState(player.oppose_group_id || '')
  const [savingOppose, setSavingOppose] = useState(false)

  const addRange = () => {
    if (!newFrom || !newTo || newFrom > newTo) return
    setBlackoutRanges(r => [...r, { from: newFrom, to: newTo }])
    setNewFrom(''); setNewTo('')
  }
  const removeRange = (i) => setBlackoutRanges(r => r.filter((_, idx) => idx !== i))

  const call = async (body) => {
    const res = await fetch(`/api/admin/players/${player.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error)
    return data
  }

  const save = async () => {
    setSaving(true)
    try {
      const data = await call({
        action: 'updateProfile',
        name: name.trim(),
        phone,
        yearOfBirth: yearOfBirth || null,
        autoJoinUntil: autoJoinUntil || null,
        blackoutRanges,
      })
      onSaved(data)
      showToast(`${data.name}'s profile updated ✓`)
    } catch (e) {
      showToast(e.message)
    } finally {
      setSaving(false)
    }
  }

  const savePin = async () => {
    if (!/^\d{4,6}$/.test(newPin)) { showToast('PIN must be 4-6 digits'); return }
    try {
      await call({ action: 'setPin', newPin })
      setNewPin('')
      showToast(`${player.name}'s PIN was set ✓`)
    } catch (e) {
      showToast(e.message)
    }
  }

  const clearAvatar = async () => {
    try {
      const data = await call({ action: 'clearAvatar' })
      onSaved(data)
      showToast(`${player.name}'s avatar removed ✓`)
    } catch (e) {
      showToast(e.message)
    }
  }

  const saveOpposeGroup = async (groupId) => {
    setOpposeGroupId(groupId)
    setSavingOppose(true)
    try {
      const data = await call({ action: 'setOpposeGroup', groupId: groupId || null })
      onSaved(data)
      showToast(groupId ? `${player.name} will now always play against the majority of that group ✓` : `${player.name}'s team-balance rule cleared ✓`)
    } catch (e) {
      showToast(e.message)
    } finally {
      setSavingOppose(false)
    }
  }

  return (
    <div style={{ background: colors.pitchMid, borderRadius: 10, padding: '12px 12px 14px', marginBottom: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 10 }}>
        Edit profile
      </div>

      {player.avatar_url && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Avatar name={player.name} src={player.avatar_url} size={40} />
          <Btn small variant="ghost" onClick={clearAvatar}>Remove avatar</Btn>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <div style={{ flex: 2 }}>
          <div style={{ fontSize: 11, color: colors.muted, marginBottom: 4 }}>Name</div>
          <input value={name} onChange={e => setName(e.target.value)} style={inputStyle} />
        </div>
        <div style={{ flex: 2 }}>
          <div style={{ fontSize: 11, color: colors.muted, marginBottom: 4 }}>Phone</div>
          <input value={phone} onChange={e => setPhone(e.target.value)} style={inputStyle} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 11, color: colors.muted, marginBottom: 4 }}>Birth year</div>
          <input type="number" value={yearOfBirth} onChange={e => setYearOfBirth(e.target.value)} placeholder="YYYY" style={inputStyle} />
        </div>
      </div>

      <div style={{ fontSize: 11, color: colors.muted, marginBottom: 4 }}>Auto-join until <span style={{ opacity: 0.7 }}>(blank = indefinitely)</span></div>
      <input type="date" value={autoJoinUntil} onChange={e => setAutoJoinUntil(e.target.value)} style={{ ...inputStyle, marginBottom: 10 }} />

      <div style={{ fontSize: 11, color: colors.muted, marginBottom: 6 }}>Blackout ranges</div>
      {blackoutRanges.map((r, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{ fontSize: 13, color: colors.grassLight, fontWeight: 600, flex: 1 }}>{r.from} → {r.to}</span>
          <button onClick={() => removeRange(i)} style={{ background: 'none', border: 'none', color: colors.danger, cursor: 'pointer', fontSize: 16, padding: '0 4px' }}>×</button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 14 }}>
        <input type="date" value={newFrom} onChange={e => setNewFrom(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
        <span style={{ color: colors.muted, fontSize: 13 }}>→</span>
        <input type="date" value={newTo} onChange={e => setNewTo(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
        <Btn small variant="ghost" onClick={addRange} disabled={!newFrom || !newTo || newFrom > newTo}>+ Add</Btn>
      </div>

      <Btn small onClick={save} disabled={saving || !name.trim()}>
        {saving ? 'Saving…' : 'Save profile'}
      </Btn>

      <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px solid ${colors.grass}22` }}>
        <div style={{ fontSize: 11, color: colors.muted, marginBottom: 6 }}>Set a specific PIN <span style={{ opacity: 0.7 }}>(bypasses the player needing to reset it themselves)</span></div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input value={newPin} onChange={e => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="4-6 digit PIN" style={{ ...inputStyle, flex: 1 }} />
          <Btn small variant="ghost" onClick={savePin} disabled={!newPin}>Set PIN</Btn>
        </div>
      </div>

      <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px solid ${colors.grass}22` }}>
        <div style={{ fontSize: 11, color: colors.muted, marginBottom: 6 }}>
          Team balance rule <span style={{ opacity: 0.7 }}>(always play against the majority of a group, together with any guest they bring)</span>
        </div>
        <select
          value={opposeGroupId}
          onChange={e => saveOpposeGroup(e.target.value)}
          disabled={savingOppose}
          style={selectStyle}
        >
          <option value="">None</option>
          {groups.map(g => <option key={g.id} value={g.id}>Always oppose: {g.name}</option>)}
        </select>
      </div>
    </div>
  )
}

function GroupsTab({ password, showToast, onGroupsChanged }) {
  const [groups, setGroups] = useState(null)
  const [players, setPlayers] = useState([])
  const [error, setError] = useState('')
  const [newGroupName, setNewGroupName] = useState('')
  const [addPlayerSelections, setAddPlayerSelections] = useState({})
  const fileInputRefs = useRef({})

  const load = () => {
    fetch('/api/admin/groups', { headers: { authorization: `Bearer ${password}` } })
      .then(res => res.ok ? res.json() : Promise.reject(new Error('Failed to load groups')))
      .then(setGroups)
      .catch(e => setError(e.message))
  }

  useEffect(() => {
    load()
    fetch('/api/admin/players', { headers: { authorization: `Bearer ${password}` } })
      .then(res => res.ok ? res.json() : [])
      .then(setPlayers)
      .catch(() => {})
  }, [password])

  const createGroup = async () => {
    if (!newGroupName.trim()) return
    try {
      const color = groupColorPalette[groups.length % groupColorPalette.length]
      const res = await fetch('/api/admin/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ name: newGroupName.trim(), color }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setGroups(gs => [...gs, data])
      setNewGroupName('')
      onGroupsChanged?.()
    } catch (e) {
      showToast(e.message)
    }
  }

  const updateColor = async (groupId, color) => {
    setGroups(gs => gs.map(g => g.id === groupId ? { ...g, color } : g))
    try {
      const res = await fetch(`/api/admin/groups/${groupId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action: 'updateSettings', color }),
      })
      if (!res.ok) throw new Error('Failed to update color')
      onGroupsChanged?.()
    } catch (e) {
      showToast(e.message)
    }
  }

  const uploadLogo = async (groupId, file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const res = await fetch(`/api/admin/groups/${groupId}/logo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
          body: JSON.stringify({ image: reader.result }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error)
        setGroups(gs => gs.map(g => g.id === groupId ? { ...g, logo_url: data.logo_url } : g))
        onGroupsChanged?.()
      } catch (e) {
        showToast(e.message)
      }
    }
    reader.readAsDataURL(file)
  }

  const removeLogo = async (groupId) => {
    try {
      const res = await fetch(`/api/admin/groups/${groupId}/logo`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${password}` },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setGroups(gs => gs.map(g => g.id === groupId ? { ...g, logo_url: null } : g))
      onGroupsChanged?.()
    } catch (e) {
      showToast(e.message)
    }
  }

  const deleteGroup = async (id) => {
    try {
      const res = await fetch(`/api/admin/groups/${id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${password}` },
      })
      if (!res.ok) throw new Error('Failed to delete group')
      setGroups(gs => gs.filter(g => g.id !== id))
      onGroupsChanged?.()
    } catch (e) {
      showToast(e.message)
    }
  }

  const memberAction = async (groupId, action, playerId) => {
    try {
      const res = await fetch(`/api/admin/groups/${groupId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ action, playerId }),
      })
      if (!res.ok) throw new Error('Action failed')
      load()
    } catch (e) {
      showToast(e.message)
    }
  }

  if (error) return <Card><p style={{ color: colors.danger, fontSize: 13 }}>{error}</p></Card>
  if (groups === null) return <Card><Spinner label="Loading groups..." /></Card>

  return (
    <div>
      <Card>
        <Label>New group</Label>
        <div style={{ display: 'flex', gap: 8 }}>
          <Input value={newGroupName} onChange={e => setNewGroupName(e.target.value)} placeholder="Group name" style={{ marginBottom: 0 }} />
          <Btn small onClick={createGroup} disabled={!newGroupName.trim()}>Create</Btn>
        </div>
      </Card>

      {groups.length === 0 && (
        <Card>
          <div style={{ textAlign: 'center', color: colors.muted, padding: '20px 0', fontSize: 15 }}>
            No groups yet. Create one above.
          </div>
        </Card>
      )}

      {groups.map(g => {
        const approved = g.members.filter(m => m.status === 'approved')
        const pending = g.members.filter(m => m.status === 'pending')
        const memberIds = new Set(g.members.map(m => m.id))
        const addablePlayers = players.filter(p => !memberIds.has(p.id))

        return (
          <Card key={g.id} style={{ borderLeft: `4px solid ${g.color || colors.grassLight}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {g.logo_url ? (
                  <img src={g.logo_url} alt="" style={{ width: 32, height: 32, borderRadius: radius.full, objectFit: 'cover', border: `1px solid ${g.color || colors.grassLight}66` }} />
                ) : (
                  <div style={{ width: 32, height: 32, borderRadius: radius.full, background: g.color || colors.grassLight, flexShrink: 0 }} />
                )}
                <Label>{g.name}</Label>
              </div>
              <Btn small variant="danger" onClick={() => deleteGroup(g.id)}>Delete</Btn>
            </div>

            {/* Theme settings */}
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 6 }}>
                Theme color
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                {groupColorPalette.map(c => (
                  <button
                    key={c}
                    onClick={() => updateColor(g.id, c)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: radius.full,
                      background: c,
                      border: (g.color || colors.grassLight).toLowerCase() === c.toLowerCase() ? `2px solid ${colors.white}` : '2px solid transparent',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 6 }}>
                Logo
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  ref={el => { fileInputRefs.current[g.id] = el }}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={e => uploadLogo(g.id, e.target.files?.[0])}
                  style={{ display: 'none' }}
                />
                <Btn small variant="ghost" onClick={() => fileInputRefs.current[g.id]?.click()}>Upload logo</Btn>
                {g.logo_url && <Btn small variant="danger" onClick={() => removeLogo(g.id)}>Remove logo</Btn>}
              </div>
            </div>

            {pending.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 6 }}>
                  Pending requests
                </div>
                {pending.map(m => (
                  <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0' }}>
                    <span style={{ fontSize: 15 }}>{m.name}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Btn small variant="ghost" onClick={() => memberAction(g.id, 'approve', m.id)}>Approve</Btn>
                      <Btn small variant="danger" onClick={() => memberAction(g.id, 'reject', m.id)}>Reject</Btn>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, marginBottom: 6 }}>
              Members ({approved.length})
            </div>
            {approved.length === 0 && <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>No members yet.</p>}
            <div style={{ display: 'flex', flexWrap: 'wrap' }}>
              {approved.map(m => (
                <PlayerChip key={m.id} name={m.name} onRemove={() => memberAction(g.id, 'removeMember', m.id)} />
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <select
                value={addPlayerSelections[g.id] || ''}
                onChange={e => setAddPlayerSelections(s => ({ ...s, [g.id]: e.target.value }))}
                style={{ ...selectStyle, marginBottom: 0, flex: 1 }}
              >
                <option value="">Add a player...</option>
                {addablePlayers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <Btn
                small
                onClick={() => {
                  const playerId = addPlayerSelections[g.id]
                  if (!playerId) return
                  memberAction(g.id, 'addMember', playerId)
                  setAddPlayerSelections(s => ({ ...s, [g.id]: '' }))
                }}
                disabled={!addPlayerSelections[g.id]}
              >
                Add
              </Btn>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

const FEEDBACK_STATUSES = ['open', 'planned', 'in_progress', 'done', 'declined']
const FEEDBACK_STATUS_LABELS = {
  open: 'Open',
  planned: 'Planned',
  in_progress: 'In progress',
  done: 'Done',
  declined: 'Declined',
}

function resizeFlyerToJpegBase64(file, maxPx = 1200) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height))
      const w = Math.round(img.width * scale)
      const h = Math.round(img.height * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      canvas.getContext('2d').drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', 0.88).split(',')[1])
    }
    img.onerror = reject
    img.src = url
  })
}

function BroadcastTab({ password, showToast }) {
  const [message, setMessage] = useState('')
  const [imageBase64, setImageBase64] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)
  const [sendPush, setSendPush] = useState(true)
  const [pin, setPin] = useState(true)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(null)
  const [loadingActive, setLoadingActive] = useState(true)
  const fileRef = useRef(null)

  useEffect(() => {
    fetch('/api/announcement')
      .then(r => r.json())
      .then(d => { setActive(d); setLoadingActive(false) })
      .catch(() => setLoadingActive(false))
  }, [])

  async function handleImageFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const b64 = await resizeFlyerToJpegBase64(file)
      setImageBase64(b64)
      setImagePreview(`data:image/jpeg;base64,${b64}`)
    } catch {
      showToast('Could not process image')
    }
  }

  function removeImage() {
    setImageBase64(null)
    setImagePreview(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function send(e) {
    e.preventDefault()
    if (!message.trim() && !imageBase64) return
    setLoading(true)
    try {
      const res = await fetch('/api/admin/announce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ message, sendPush, pin, imageBase64 }),
      })
      if (!res.ok) { const d = await res.json(); showToast(d.error || 'Failed'); return }
      showToast(sendPush && pin ? '📣 Sent push + pinned to homepage' : sendPush ? '📣 Push sent' : '📌 Pinned to homepage')
      setMessage('')
      removeImage()
      if (pin) setActive({ message, image_url: imagePreview, created_at: new Date().toISOString() })
    } finally {
      setLoading(false)
    }
  }

  async function clear() {
    await fetch('/api/admin/announce', { method: 'DELETE', headers: { authorization: `Bearer ${password}` } })
    setActive(null)
    showToast('Announcement cleared')
  }

  const checkStyle = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: colors.muted, cursor: 'pointer', marginBottom: 8 }

  return (
    <Card>
      <Label>📣 Broadcast</Label>
      {active && (
        <div style={{ background: '#f59e0b18', border: '1px solid #f59e0b44', borderRadius: 8, overflow: 'hidden', marginBottom: 14 }}>
          <div style={{ fontSize: 11, color: '#f59e0b', fontWeight: 700, padding: '8px 12px 0' }}>PINNED NOW</div>
          {active.image_url && <img src={active.image_url} alt="" style={{ width: '100%', display: 'block', maxHeight: 180, objectFit: 'cover' }} />}
          {active.message && <div style={{ fontSize: 13, color: colors.white, padding: '8px 12px' }}>{active.message}</div>}
          <button onClick={clear} style={{ margin: '0 12px 10px', fontSize: 11, color: colors.muted, background: 'none', border: `1px solid ${colors.grass}33`, borderRadius: 6, padding: '3px 10px', cursor: 'pointer' }}>
            Clear
          </button>
        </div>
      )}
      {loadingActive && <p style={{ color: colors.muted, fontSize: 13 }}>Loading…</p>}
      <form onSubmit={send}>
        {imagePreview ? (
          <div style={{ position: 'relative', marginBottom: 12 }}>
            <img src={imagePreview} alt="Preview" style={{ width: '100%', borderRadius: 8, maxHeight: 200, objectFit: 'cover', display: 'block' }} />
            <button
              type="button"
              onClick={removeImage}
              style={{ position: 'absolute', top: 6, right: 6, background: 'rgba(0,0,0,0.6)', border: 'none', color: '#fff', borderRadius: '50%', width: 24, height: 24, cursor: 'pointer', fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >×</button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            style={{ width: '100%', background: colors.pitchMid, border: `1.5px dashed ${colors.grass}44`, color: colors.muted, borderRadius: 8, padding: '12px', fontSize: 13, cursor: 'pointer', marginBottom: 12, textAlign: 'center' }}
          >
            📎 Attach flyer / image (optional)
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImageFile} />
        <textarea
          value={message}
          onChange={e => setMessage(e.target.value)}
          placeholder="Caption or message (optional if image attached)"
          maxLength={280}
          rows={3}
          style={{ width: '100%', background: colors.pitchMid, border: `1px solid ${colors.grass}33`, color: colors.white, borderRadius: 8, padding: '10px 12px', fontSize: 13, resize: 'vertical', boxSizing: 'border-box', marginBottom: 12 }}
        />
        <label style={checkStyle}>
          <input type="checkbox" checked={sendPush} onChange={e => setSendPush(e.target.checked)} />
          Send push notification to all subscribers
        </label>
        <label style={checkStyle}>
          <input type="checkbox" checked={pin} onChange={e => setPin(e.target.checked)} />
          Pin to homepage until cleared
        </label>
        <Btn style={{ marginTop: 8 }} disabled={loading || (!message.trim() && !imageBase64) || (!sendPush && !pin)}>
          {loading ? 'Sending…' : '📣 Broadcast'}
        </Btn>
      </form>
    </Card>
  )
}

function PenaltiesTab({ password, showToast }) {
  const [penalties, setPenalties] = useState(null)
  const [showCompleted, setShowCompleted] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editReason, setEditReason] = useState('')

  const load = () => {
    fetch('/api/admin/penalties?pending=false', { headers: { authorization: `Bearer ${password}` } })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(setPenalties)
      .catch(() => showToast('Failed to load penalties'))
  }

  useEffect(() => { load() }, [password])

  const markDone = async (id) => {
    try {
      await fetch(`/api/admin/penalties?id=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ completed: true }),
      })
      setPenalties(ps => ps.map(p => p.id === id ? { ...p, completed: true } : p))
      showToast('Penalty marked as served ✓')
    } catch { showToast('Failed') }
  }

  const saveReason = async (id) => {
    try {
      const res = await fetch(`/api/admin/penalties?id=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ reason: editReason }),
      })
      const data = await res.json()
      setPenalties(ps => ps.map(p => p.id === id ? { ...p, reason: data.reason } : p))
      setEditingId(null)
    } catch { showToast('Failed') }
  }

  const remove = async (id) => {
    if (!window.confirm('Remove this penalty record?')) return
    try {
      await fetch(`/api/admin/penalties?id=${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${password}` } })
      setPenalties(ps => ps.filter(p => p.id !== id))
    } catch { showToast('Failed') }
  }

  const pending = (penalties || []).filter(p => !p.completed)
  const completed = (penalties || []).filter(p => p.completed)

  return (
    <div>
      <Card>
        <Label>🚫 No-show Penalties</Label>
        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 16px' }}>
          When admin marks a player as a no-show, a penalty (e.g. goalie first half) is automatically created.
          Mark it done once they've served it at the next game.
        </p>

        {penalties === null && <p style={{ color: colors.muted, fontSize: 13 }}>Loading…</p>}

        {pending.length === 0 && penalties !== null && (
          <p style={{ color: colors.muted, fontSize: 13, textAlign: 'center', padding: '12px 0' }}>
            No pending penalties 🎉
          </p>
        )}

        {pending.map(p => (
          <div key={p.id} style={{
            display: 'flex', alignItems: 'flex-start', gap: 10,
            padding: '10px 0', borderBottom: `1px solid ${colors.grass}22`,
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 15, color: colors.white }}>{p.player_name}</div>
              {p.poll_title && (
                <div style={{ color: colors.muted, fontSize: 13 }}>No-show: {p.poll_title}</div>
              )}
              {editingId === p.id ? (
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <input
                    value={editReason}
                    onChange={e => setEditReason(e.target.value)}
                    style={{ flex: 1, background: colors.pitchMid, border: `1px solid ${colors.grass}44`, color: colors.white, borderRadius: 6, padding: '4px 8px', fontSize: 13 }}
                  />
                  <Btn small onClick={() => saveReason(p.id)}>Save</Btn>
                  <Btn small variant="ghost" onClick={() => setEditingId(null)}>✕</Btn>
                </div>
              ) : (
                <div
                  style={{ color: colors.danger, fontSize: 13, marginTop: 2, cursor: 'pointer' }}
                  onClick={() => { setEditingId(p.id); setEditReason(p.reason || '') }}
                  title="Tap to edit penalty"
                >
                  ⚠️ {p.reason || 'Penalty to serve'} <span style={{ color: colors.muted, fontSize: 11 }}>✏️</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0, marginTop: 2 }}>
              <Btn small onClick={() => markDone(p.id)}>✓ Done</Btn>
              <Btn small variant="danger" onClick={() => remove(p.id)}>✕</Btn>
            </div>
          </div>
        ))}

        {completed.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <button
              onClick={() => setShowCompleted(v => !v)}
              style={{ background: 'none', border: 'none', color: colors.muted, fontSize: 13, cursor: 'pointer', padding: 0 }}
            >
              {showCompleted ? '▲ Hide completed' : `▼ Show ${completed.length} completed`}
            </button>
            {showCompleted && completed.map(p => (
              <div key={p.id} style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '8px 0', borderBottom: `1px solid ${colors.grass}11`, opacity: 0.5,
              }}>
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: 13, color: colors.white }}>{p.player_name}</span>
                  <span style={{ fontSize: 13, color: colors.muted, marginLeft: 8 }}>✓ {p.reason}</span>
                </div>
                <Btn small variant="danger" onClick={() => remove(p.id)}>✕</Btn>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function FeedbackTab({ password, showToast }) {
  const [requests, setRequests] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/feature-requests')
      .then(res => res.ok ? res.json() : Promise.reject(new Error('Failed to load suggestions')))
      .then(setRequests)
      .catch(e => setError(e.message))
  }, [])

  const setStatus = async (id, status) => {
    setRequests(rs => rs.map(r => r.id === id ? { ...r, status } : r))
    try {
      const res = await fetch(`/api/admin/feature-requests/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ status }),
      })
      if (!res.ok) throw new Error((await res.json()).error)
    } catch (e) {
      showToast(e.message)
    }
  }

  const deleteRequest = async (id) => {
    if (!confirm('Delete this suggestion?')) return
    try {
      const res = await fetch(`/api/admin/feature-requests/${id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${password}` },
      })
      if (!res.ok) throw new Error('Failed to delete')
      setRequests(rs => rs.filter(r => r.id !== id))
    } catch (e) {
      showToast(e.message)
    }
  }

  if (error) return <Card><p style={{ color: colors.danger, fontSize: 13 }}>{error}</p></Card>
  if (requests === null) return <Card><Spinner label="Loading suggestions..." /></Card>

  if (requests.length === 0) {
    return (
      <Card>
        <div style={{ textAlign: 'center', color: colors.muted, padding: '20px 0', fontSize: 15 }}>
          No suggestions yet. Share the <Link href="/feedback" style={{ color: colors.accent }}>suggestion box link</Link> with the group.
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <Label>{requests.length} suggestion{requests.length === 1 ? '' : 's'}</Label>
      {requests.map(r => (
        <div
          key={r.id}
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
            flexWrap: 'wrap', padding: '10px 0', borderBottom: `1px solid ${colors.grass}22`, gap: 10,
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{r.title}</div>
            {r.description && <div style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>{r.description}</div>}
            <div style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
              ▲ {r.upvotes?.length || 0} upvote{r.upvotes?.length === 1 ? '' : 's'}
              {r.author_name && <> · {r.author_name}</>}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <select
              value={r.status}
              onChange={e => setStatus(r.id, e.target.value)}
              style={skillSelectStyle}
            >
              {FEEDBACK_STATUSES.map(s => (
                <option key={s} value={s}>{FEEDBACK_STATUS_LABELS[s]}</option>
              ))}
            </select>
            <Btn small variant="danger" onClick={() => deleteRequest(r.id)}>Delete</Btn>
          </div>
        </div>
      ))}
    </Card>
  )
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function pad2(n) { return String(n).padStart(2, '0') }

// Converts an ISO datetime string to the "YYYY-MM-DDTHH:mm" format
// expected by <input type="datetime-local"> in the local timezone.
function toLocalInputValue(iso) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function RecurringTab({ password, groups, showToast }) {
  const [templates, setTemplates] = useState(null)
  const [error, setError] = useState('')

  const [title, setTitle] = useState('Weekend Pickup ⚽')
  const [location, setLocation] = useState(LOCATIONS[0].name)
  const [customLocation, setCustomLocation] = useState('')
  const [weekday, setWeekday] = useState(6) // Saturday
  const [slotOffsets, setSlotOffsets] = useState([{ dayOffset: 0, time: '18:00' }])
  const [minPlayers, setMinPlayers] = useState(12)
  const [maxPlayers, setMaxPlayers] = useState(22)
  const [leadDays, setLeadDays] = useState(6)
  const [visibility, setVisibility] = useState('all')
  const [selectedGroupIds, setSelectedGroupIds] = useState([])
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState(null)

  const toggleGroup = (id) => setSelectedGroupIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])

  const updateSlot = (i, field, value) => setSlotOffsets(s => s.map((slot, idx) => idx === i ? { ...slot, [field]: value } : slot))
  const addSlot = () => setSlotOffsets(s => [...s, { dayOffset: 0, time: '18:00' }])
  const removeSlot = (i) => setSlotOffsets(s => s.filter((_, idx) => idx !== i))

  const resetForm = () => {
    setEditingId(null)
    setTitle('Weekend Pickup ⚽')
    setLocation(LOCATIONS[0].name)
    setCustomLocation('')
    setWeekday(6)
    setSlotOffsets([{ dayOffset: 0, time: '18:00' }])
    setMinPlayers(8)
    setMaxPlayers(18)
    setLeadDays(6)
    setVisibility('all')
    setSelectedGroupIds([])
  }

  const startEdit = (t) => {
    setEditingId(t.id)
    setTitle(t.title)
    const known = LOCATIONS.some(l => l.name === t.location)
    setLocation(known ? t.location : 'Other')
    setCustomLocation(known ? '' : t.location)
    setWeekday(t.weekday)
    setSlotOffsets(t.slot_offsets.map(s => ({ dayOffset: s.dayOffset, time: `${pad2(s.hour)}:${pad2(s.minute)}` })))
    setMinPlayers(t.min_players)
    setMaxPlayers(t.max_players)
    setLeadDays(t.lead_days)
    setVisibility(t.visibility)
    setSelectedGroupIds(t.group_ids || [])
  }

  const load = () => {
    fetch('/api/admin/templates', { headers: { authorization: `Bearer ${password}` } })
      .then(res => res.ok ? res.json() : Promise.reject(new Error('Failed to load recurring polls')))
      .then(setTemplates)
      .catch(e => setError(e.message))
  }

  useEffect(() => { load() }, [password])

  const submit = async () => {
    const finalLocation = location === 'Other' ? customLocation.trim() : location
    if (!title || !finalLocation) {
      showToast('Fill in a title and location')
      return
    }
    if (visibility === 'groups' && selectedGroupIds.length === 0) {
      showToast('Select at least one group')
      return
    }
    setCreating(true)
    try {
      const body = {
        title,
        location: finalLocation,
        weekday,
        slotOffsets: slotOffsets.map(s => {
          const [hour, minute] = s.time.split(':').map(Number)
          return { dayOffset: Number(s.dayOffset), hour, minute }
        }),
        minPlayers,
        maxPlayers,
        visibility,
        groupIds: selectedGroupIds,
        leadDays,
      }

      const res = await fetch(editingId ? `/api/admin/templates/${editingId}` : '/api/admin/templates', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)

      if (editingId) {
        setTemplates(ts => ts.map(t => t.id === editingId ? data : t))
        showToast('Recurring poll updated!')
        resetForm()
      } else {
        setTemplates(ts => [...ts, data])
        showToast('Recurring poll created!')
      }
    } catch (e) {
      showToast(e.message)
    } finally {
      setCreating(false)
    }
  }

  const toggleActive = async (template) => {
    setTemplates(ts => ts.map(t => t.id === template.id ? { ...t, active: !t.active } : t))
    try {
      const res = await fetch(`/api/admin/templates/${template.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${password}` },
        body: JSON.stringify({ active: !template.active }),
      })
      if (!res.ok) throw new Error('Failed to update')
    } catch (e) {
      showToast(e.message)
      load()
    }
  }

  const deleteTemplate = async (id) => {
    if (!window.confirm('Delete this recurring poll? Future games will no longer be created automatically.')) return
    try {
      const res = await fetch(`/api/admin/templates/${id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${password}` },
      })
      if (!res.ok) throw new Error('Failed to delete')
      setTemplates(ts => ts.filter(t => t.id !== id))
      if (editingId === id) resetForm()
    } catch (e) {
      showToast(e.message)
    }
  }

  return (
    <div>
      <Card>
        <Label>{editingId ? 'Edit recurring poll' : 'Recurring poll'}</Label>
        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 12px' }}>
          Automatically creates a new poll every week, {leadDays} day{leadDays === 1 ? '' : 's'} before game day.
        </p>
        <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Game title" />

        <select value={location} onChange={e => setLocation(e.target.value)} style={selectStyle}>
          {LOCATIONS.map(l => (
            <option key={l.name} value={l.name}>{l.name} ({l.boot} boots)</option>
          ))}
          <option value="Other">Other...</option>
        </select>
        {location === 'Other' && (
          <Input value={customLocation} onChange={e => setCustomLocation(e.target.value)} placeholder="Location / field name" />
        )}

        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Day of the game:</p>
        <select value={weekday} onChange={e => setWeekday(Number(e.target.value))} style={selectStyle}>
          {WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}
        </select>

        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Proposed time slots:</p>
        {slotOffsets.map((slot, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              value={slot.dayOffset}
              onChange={e => updateSlot(i, 'dayOffset', e.target.value)}
              style={{ ...selectStyle, flex: 1 }}
            >
              <option value={0}>{WEEKDAYS[weekday]}</option>
              <option value={1}>{WEEKDAYS[(weekday + 1) % 7]} (+1 day)</option>
              <option value={2}>{WEEKDAYS[(weekday + 2) % 7]} (+2 days)</option>
            </select>
            <Input
              type="time"
              value={slot.time}
              onChange={e => updateSlot(i, 'time', e.target.value)}
              style={{ flex: 1 }}
            />
            {slotOffsets.length > 1 && (
              <button
                onClick={() => removeSlot(i)}
                style={{ background: 'none', border: 'none', color: colors.muted, fontSize: 18, cursor: 'pointer', padding: '0 4px 10px' }}
              >
                ×
              </button>
            )}
          </div>
        ))}
        <div style={{ marginBottom: 14 }}>
          <Btn small variant="ghost" onClick={addSlot}>+ Add another time</Btn>
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Min players</p>
            <Input type="number" value={minPlayers} onChange={e => setMinPlayers(Number(e.target.value))} />
          </div>
          <div style={{ flex: 1 }}>
            <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Max players</p>
            <Input type="number" value={maxPlayers} onChange={e => setMaxPlayers(Number(e.target.value))} />
          </div>
          <div style={{ flex: 1 }}>
            <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Lead days</p>
            <Input type="number" value={leadDays} onChange={e => setLeadDays(Number(e.target.value))} min={1} max={13} />
          </div>
        </div>

        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>Who can join?</p>
        <select value={visibility} onChange={e => setVisibility(e.target.value)} style={selectStyle}>
          <option value="all">Everyone</option>
          <option value="groups">Specific group(s)</option>
        </select>
        {visibility === 'groups' && (
          <div style={{ marginBottom: 14 }}>
            {groups.length === 0 && (
              <p style={{ color: colors.muted, fontSize: 13 }}>No groups yet — create one in the Groups tab first.</p>
            )}
            {groups.map(g => (
              <label key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: colors.white, padding: '4px 0', cursor: 'pointer' }}>
                <input type="checkbox" checked={selectedGroupIds.includes(g.id)} onChange={() => toggleGroup(g.id)} />
                <span style={{ width: 10, height: 10, borderRadius: radius.full, background: g.color || colors.grassLight, flexShrink: 0 }} />
                {g.name}
              </label>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <Btn full onClick={submit} disabled={creating}>
            {creating ? 'Saving...' : editingId ? 'Save changes' : 'Create recurring poll'}
          </Btn>
          {editingId && (
            <Btn variant="ghost" onClick={resetForm}>Cancel</Btn>
          )}
        </div>
      </Card>

      {error && <Card><p style={{ color: colors.danger, fontSize: 13 }}>{error}</p></Card>}
      {templates === null && !error && <Card><Spinner /></Card>}

      {templates && templates.length > 0 && (
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 2 }}>Run now</div>
              <div style={{ color: colors.muted, fontSize: 13 }}>Force-create any polls that are due now (runs the daily cron immediately)</div>
            </div>
            <Btn small onClick={async () => {
              try {
                const res = await fetch('/api/cron/recurring-polls', { headers: { authorization: `Bearer ${password}` } })
                const data = await res.json()
                if (!res.ok) throw new Error(data.error)
                showToast(data.created > 0 ? `✅ Created ${data.created} poll${data.created === 1 ? '' : 's'}` : 'No polls due yet — check lead_days setting')
                load()
              } catch (e) {
                showToast(e.message || 'Failed to run')
              }
            }}>▶ Run now</Btn>
          </div>
        </Card>
      )}

      {templates && templates.map(t => {
        const templateGroups = t.visibility === 'groups' ? t.group_ids.map(id => groups.find(g => g.id === id)).filter(Boolean) : []
        return (
          <Card key={t.id} style={!t.active ? { opacity: 0.6 } : {}}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 2 }}>{t.title}</div>
                <div style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}>{t.location}</div>
                <div style={{ color: colors.muted, fontSize: 13 }}>
                  Every {WEEKDAYS[t.weekday]} ·{' '}
                  {t.slot_offsets.map((s, i) => (
                    <span key={i}>
                      {WEEKDAYS[(t.weekday + s.dayOffset) % 7]} {pad2(s.hour % 12 === 0 ? 12 : s.hour % 12)}:{pad2(s.minute)} {s.hour < 12 ? 'AM' : 'PM'}
                      {i < t.slot_offsets.length - 1 ? ', ' : ''}
                    </span>
                  ))}
                </div>
                <div style={{ color: colors.muted, fontSize: 13, marginTop: 4 }}>
                  {t.min_players}-{t.max_players} players · opens {t.lead_days} day{t.lead_days === 1 ? '' : 's'} before
                  {templateGroups.length > 0 && <> · {templateGroups.map(g => g.name).join(', ')}</>}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                <Pill color={t.active ? colors.cardGreen : colors.muted}>{t.active ? 'Active' : 'Paused'}</Pill>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Btn small variant="ghost" onClick={() => startEdit(t)}>Edit</Btn>
                  <Btn small variant="ghost" onClick={() => toggleActive(t)}>{t.active ? 'Pause' : 'Resume'}</Btn>
                  <Btn small variant="danger" onClick={() => deleteTemplate(t.id)}>Delete</Btn>
                </div>
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

export default function AdminPage() {
  const [polls, setPolls] = useState([])
  const [password, setPassword] = useState('')
  const [authed, setAuthed] = useState(false)
  const [tab, setTab] = useState('create')
  const [manageFilter, setManageFilter] = useState('open')
  const [prefill, setPrefill] = useState(null)
  const [toast, setToast] = useState('')
  const [loading, setLoading] = useState(false)
  const [authErr, setAuthErr] = useState('')
  const [groups, setGroups] = useState([])
  const [pendingPenaltyCount, setPendingPenaltyCount] = useState(0)

  const appUrl = typeof window !== 'undefined' ? window.location.origin : ''

  const teamHistory = useMemo(() => {
    const h = {}
    polls.filter(p => p.teams && (p.status === 'confirmed' || p.status === 'finished')).forEach(p => {
      ;(p.teams.teamA || []).filter(pl => !pl.isGuest).forEach(pl => {
        if (!h[pl.name]) h[pl.name] = { w: 0, c: 0 }
        h[pl.name].w++
      })
      ;(p.teams.teamB || []).filter(pl => !pl.isGuest).forEach(pl => {
        if (!h[pl.name]) h[pl.name] = { w: 0, c: 0 }
        h[pl.name].c++
      })
    })
    return h
  }, [polls])

  const showToast = msg => { setToast(msg); setTimeout(() => setToast(''), 3000) }

  const loadGroups = () => {
    fetch('/api/groups').then(res => res.ok ? res.json() : []).then(setGroups).catch(() => {})
  }

  const loadPenaltyCount = (pwd) => {
    if (!pwd) return
    fetch('/api/admin/penalties', { headers: { authorization: `Bearer ${pwd}` } })
      .then(r => r.ok ? r.json() : [])
      .then(data => setPendingPenaltyCount(Array.isArray(data) ? data.filter(p => !p.completed).length : 0))
      .catch(() => {})
  }

  useEffect(() => {
    loadGroups()
  }, [])

  const login = async () => {
    setLoading(true)
    setAuthErr('')
    try {
      const res = await fetch('/api/admin/polls', {
        headers: { authorization: `Bearer ${password}` },
      })
      if (!res.ok) throw new Error('Wrong password')
      const data = await res.json()
      setPolls(data)
      setAuthed(true)
      localStorage.setItem('pitchup_admin', JSON.stringify({ password, ts: Date.now() }))
      loadPenaltyCount(password)
    } catch (e) {
      setAuthErr(e.message)
    } finally {
      setLoading(false)
    }
  }

  const handleCreated = (poll, pwd) => {
    setPolls(prev => [poll, ...prev])
    setPassword(pwd)
    setAuthed(true)
    setTab('manage')
    if (poll.visibility === 'groups') {
      const names = poll.group_ids.map(id => groups.find(g => g.id === id)?.name || '?').join(', ')
      showToast(`Poll created! Restricted to ${names} — share the link with them directly.`)
    } else {
      showToast('Poll created! Share the link.')
    }
  }

  const handleAction = (id, updated) => {
    if (!updated) {
      setPolls(prev => prev.filter(p => p.id !== id))
      showToast('Poll deleted.')
    } else {
      setPolls(prev => prev.map(p => p.id === id ? updated : p))
      showToast('Done!')
    }
  }

  // Login gate
  if (!authed) {
    return (
      <Layout title="Admin — PitchUp">
        <Card>
          <Label>Admin access</Label>
          <h2 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 16px' }}>Enter your password</h2>
          <Input
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Admin password"
            type="password"
          />
          {authErr && <p style={{ color: colors.danger, fontSize: 13, marginBottom: 10 }}>{authErr}</p>}
          <Btn full onClick={login} disabled={loading || !password}>
            {loading ? 'Checking...' : 'Sign in'}
          </Btn>

          {/* Also allow creating without being signed in */}
          <div style={{ marginTop: 16, textAlign: 'center' }}>
            <button
              onClick={() => setAuthed(true)}
              style={{ background: 'none', border: 'none', color: colors.muted, fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}
            >
              Skip login — just create a poll
            </button>
          </div>
        </Card>
        <Toast msg={toast} />
      </Layout>
    )
  }

  return (
    <Layout title="Admin — PitchUp">
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {['create', 'manage', 'recurring', 'roster', 'groups', 'broadcast', 'penalties', 'feedback'].map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              background: tab === t ? colors.accent : 'transparent',
              color: tab === t ? colors.pitch : colors.muted,
              border: 'none',
              borderRadius: 6,
              padding: '6px 14px',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
              position: 'relative',
            }}
          >
            {t === 'create' ? '➕ New Poll'
              : t === 'manage' ? (
                <>📋 Manage ({polls.filter(p => p.status !== 'pending').length}){polls.filter(p => p.status === 'pending').length > 0 && <span style={{ marginLeft: 6, background: '#fbbf24', color: '#000', borderRadius: 10, padding: '1px 6px', fontSize: 11, fontWeight: 800 }}>{polls.filter(p => p.status === 'pending').length}</span>}</>
              )
              : t === 'recurring' ? '🔁 Recurring'
              : t === 'roster' ? '👥 Roster'
              : t === 'groups' ? '🏷️ Groups'
              : t === 'broadcast' ? '📣 Broadcast'
              : t === 'penalties' ? (
                <>🚫 Penalties{pendingPenaltyCount > 0 && <span style={{ marginLeft: 6, background: colors.danger, color: '#fff', borderRadius: 10, padding: '1px 6px', fontSize: 11, fontWeight: 800 }}>{pendingPenaltyCount}</span>}</>
              )
              : '💡 Feedback'}
          </button>
        ))}
      </div>

      {tab === 'create' && <CreatePollForm key={prefill?.id || 'new'} prefill={prefill} onCreated={(data, pw) => { setPrefill(null); handleCreated(data, pw) }} groups={groups} />}

      {tab === 'recurring' && <RecurringTab password={password} groups={groups} showToast={showToast} />}

      {tab === 'roster' && <RosterTab password={password} showToast={showToast} />}

      {tab === 'groups' && <GroupsTab password={password} showToast={showToast} onGroupsChanged={loadGroups} />}

      {tab === 'broadcast' && <BroadcastTab password={password} showToast={showToast} />}

      {tab === 'penalties' && <PenaltiesTab password={password} showToast={showToast} />}

      {tab === 'feedback' && <FeedbackTab password={password} showToast={showToast} />}

      {tab === 'manage' && (
        <div>
          {/* Pending game requests — shown prominently at the top */}
          {polls.filter(p => p.status === 'pending').map(poll => (
            <PendingPollCard key={poll.id} poll={poll} password={password} onAction={handleAction} />
          ))}

          {/* Sub-tabs: Open / Confirmed / Past */}
          {polls.filter(p => p.status !== 'pending').length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginBottom: 14, background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: 4 }}>
              {[
                { key: 'open', label: '🟢 Open', count: polls.filter(p => p.status === 'open').length },
                { key: 'confirmed', label: '✅ Confirmed', count: polls.filter(p => p.status === 'confirmed').length },
                { key: 'past', label: '📁 Past', count: polls.filter(p => p.status === 'cancelled' || p.status === 'finished').length },
              ].map(({ key, label, count }) => (
                <button
                  key={key}
                  onClick={() => setManageFilter(key)}
                  style={{
                    flex: 1, background: manageFilter === key ? colors.pitchCard : 'transparent',
                    border: 'none', borderRadius: 8, padding: '7px 4px', fontSize: 13, fontWeight: 700,
                    color: manageFilter === key ? colors.white : colors.muted, cursor: 'pointer',
                  }}
                >
                  {label}{count > 0 ? ` (${count})` : ''}
                </button>
              ))}
            </div>
          )}

          {polls.filter(p => p.status !== 'pending').length === 0 && polls.filter(p => p.status === 'pending').length === 0 && (
            <Card>
              <div style={{ textAlign: 'center', color: colors.muted, padding: '20px 0', fontSize: 15 }}>
                No polls yet. Create one first!
              </div>
            </Card>
          )}
          {polls.filter(p => {
            if (p.status === 'pending') return false
            if (manageFilter === 'open') return p.status === 'open'
            if (manageFilter === 'confirmed') return p.status === 'confirmed'
            if (manageFilter === 'past') return p.status === 'cancelled' || p.status === 'finished'
            return true
          }).map(poll => (
            <PollCard
              key={poll.id}
              poll={poll}
              password={password}
              onAction={handleAction}
              onDuplicate={p => { setPrefill(p); setTab('create') }}
              appUrl={appUrl}
              groups={groups}
              teamHistory={teamHistory}
              showToast={showToast}
            />
          ))}
        </div>
      )}

      <Toast msg={toast} />
    </Layout>
  )
}
