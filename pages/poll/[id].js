import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import Layout from '../../components/Layout'
import { Card, Label, ProgressBar, Btn, Input, Pill, PlayerChip, Avatar, Toast, GoalCelebration, WeatherBadge } from '../../components/UI'
import TeamFormationPitch from '../../components/TeamFormationPitch'
import { supabase } from '../../lib/supabase'
import { apiFetch } from '../../lib/clientAuth'
import { colors, radius } from '../../lib/tokens'
import { formatSlot, getActivePlayers, getWaitlist, getTotalSpots, expandWithGuests, getTentativePlayers, teamAvgYear } from '../../lib/teams'
import { getCutoffTime } from '../../lib/pollStatus'
import { findLocation } from '../../lib/locations'

// ── Share-this-poll link (visible to every visitor, not just admin) ────────────
function SharePollLink({ poll, inviteText, setToast }) {
  const handleShare = async () => {
    const url = window.location.href
    const shareData = { title: poll.title, text: inviteText, url }
    if (navigator.share && navigator.canShare?.(shareData)) {
      try { await navigator.share(shareData) } catch (_) { /* user cancelled */ }
    } else {
      await navigator.clipboard.writeText(url)
      setToast('Link copied!')
      setTimeout(() => setToast(''), 2500)
    }
  }
  return (
    <button
      onClick={handleShare}
      style={{
        background: '#25D366', color: '#fff', border: 'none', borderRadius: 8,
        padding: '8px 16px', fontWeight: 700, fontSize: 13, cursor: 'pointer',
        display: 'inline-flex', alignItems: 'center', gap: 6,
      }}
    >
      🔗 Share poll link
    </button>
  )
}

// ── Venue info (map link + boot type) ──────────────────────────────────────────
function VenueInfo({ location }) {
  const venue = findLocation(location)
  if (!venue) return null
  return (
    <a
      href={venue.mapUrl}
      target="_blank"
      rel="noopener noreferrer"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: colors.muted, fontSize: 13, textDecoration: 'none' }}
    >
      🗺️ Map · {venue.boot} boots
    </a>
  )
}

// ── Cancelled game view ─────────────────────────────────────────────────────────
function GameCancelled({ poll }) {
  return (
    <Card highlight>
      <Label>Game cancelled</Label>
      <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 4px', letterSpacing: '-0.5px', color: colors.danger }}>
        {poll.title}
      </h1>
      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 12px' }}>{poll.location}</p>
      <div style={{ textAlign: 'center', padding: '12px 0', color: colors.muted }}>
        <div style={{ fontSize: 32, marginBottom: 10 }}>😕</div>
        <p style={{ fontSize: 15 }}>
          Not enough players joined ({(poll.players || []).length}/{poll.min_players} minimum) — game is off.
        </p>
      </div>
    </Card>
  )
}

// ── Position summary ──────────────────────────────────────────────────────────
function PositionSummary({ players }) {
  const counts = {}
  players.forEach(p => {
    if (p.isGuest) return
    const positions = p.positions?.length ? p.positions : ['Any']
    positions.forEach(pos => { counts[pos] = (counts[pos] || 0) + 1 })
  })
  const order = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward', 'Any']
  const abbr = { Goalkeeper: 'GK', Defender: 'DEF', Midfielder: 'MID', Forward: 'FWD', Any: 'ANY' }
  const parts = order.filter(p => counts[p]).map(p => `${abbr[p]} ×${counts[p]}`)
  if (!parts.length) return null
  return <div style={{ fontSize: 11, color: colors.muted, marginTop: 4, letterSpacing: '0.04em' }}>{parts.join(' · ')}</div>
}

// ── MVP Voting ────────────────────────────────────────────────────────────────
function MvpVoting({ poll }) {
  const [voterName, setVoterName] = useState('')
  const [myPick, setMyPick] = useState(() => typeof window !== 'undefined' ? localStorage.getItem(`mvp_voted_${poll.id}`) || '' : '')
  const [mvpVotes, setMvpVotes] = useState(poll.mvp_votes || [])
  const [toast, setToast] = useState('')

  useEffect(() => {
    const saved = localStorage.getItem('pitchup_player')
    if (saved) setVoterName(JSON.parse(saved).name)
  }, [])

  if (!poll.game_time || new Date(poll.game_time) >= new Date()) return null

  const { teamA = [], teamB = [] } = poll.teams || {}
  const allPlayers = [...teamA, ...teamB].filter(p => !p.isGuest)

  const counts = {}
  mvpVotes.forEach(v => { counts[v.votedFor] = (counts[v.votedFor] || 0) + 1 })
  const sorted = allPlayers
    .map(p => ({ name: p.name, votes: counts[p.name] || 0 }))
    .filter(p => p.votes > 0)
    .sort((a, b) => b.votes - a.votes)
  const maxVotes = sorted[0]?.votes || 1

  const castVote = async (name) => {
    if (!voterName.trim()) return
    try {
      const res = await apiFetch(`/api/poll/${poll.id}/mvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voterName: voterName.trim(), votedFor: name }),
      })
      const data = await res.json()
      if (res.ok) {
        setMvpVotes(data.mvpVotes)
        localStorage.setItem(`mvp_voted_${poll.id}`, name)
        setMyPick(name)
        setToast(`⭐ Voted for ${name}!`)
        setTimeout(() => setToast(''), 2500)
      } else {
        setToast(data.error || 'Could not record your vote')
        setTimeout(() => setToast(''), 3000)
      }
    } catch {}
  }

  return (
    <Card>
      <Label>Man of the Match ⭐</Label>

      {/* Live vote tally */}
      {sorted.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          {sorted.map((p, i) => (
            <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ width: 18, fontSize: 13, textAlign: 'center', flexShrink: 0 }}>{i === 0 ? '⭐' : ''}</div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: myPick === p.name ? colors.accent : colors.white }}>
                    {p.name}{myPick === p.name ? ' ✓' : ''}
                  </span>
                  <span style={{ fontSize: 13, color: colors.muted }}>{p.votes} vote{p.votes !== 1 ? 's' : ''}</span>
                </div>
                <div style={{ height: 4, background: colors.pitchMid, borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%',
                    width: `${(p.votes / maxVotes) * 100}%`,
                    background: i === 0 ? colors.accent : colors.grass,
                    borderRadius: 2,
                    transition: 'width 0.4s ease',
                  }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Voting */}
      {!voterName && (
        <Input value={voterName} onChange={e => setVoterName(e.target.value)} placeholder="Your name to vote" />
      )}
      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
        {myPick ? `Your pick: ${myPick} — tap another to change` : 'Who stood out today?'}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {allPlayers.map((p, i) => (
          <button
            key={i}
            onClick={() => castVote(p.name)}
            disabled={!voterName.trim()}
            style={{
              background: myPick === p.name ? colors.accent + '22' : colors.pitchMid,
              border: `1.5px solid ${myPick === p.name ? colors.accent : colors.grass + '33'}`,
              color: myPick === p.name ? colors.accent : colors.white,
              borderRadius: 8,
              padding: '6px 14px',
              fontSize: 13,
              fontWeight: 600,
              cursor: voterName.trim() ? 'pointer' : 'default',
              opacity: voterName.trim() ? 1 : 0.5,
              transition: 'all 0.15s',
            }}
          >
            {p.name}
          </button>
        ))}
      </div>
      {toast && <Toast msg={toast} />}
    </Card>
  )
}

// ── Shared in-app leave confirmation modal ────────────────────────────────────
function LeaveModal({ label, needsPin, onConfirm, onCancel, loading }) {
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')

  const submit = async () => {
    if (needsPin && !/^\d{4,6}$/.test(pin)) { setErr('Enter your 4–6 digit PIN'); return }
    setErr('')
    await onConfirm(pin)
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ background: '#0d1f38', borderRadius: '20px 20px 0 0', padding: '24px 20px 32px', width: '100%', maxWidth: 480 }}>
        <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 8 }}>{label}</div>
        {needsPin ? (
          <>
            <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
              Your account has a PIN set — enter it to confirm it's you.
            </p>
            <Input
              type="password"
              inputMode="numeric"
              placeholder="Your PIN (4–6 digits)"
              value={pin}
              onChange={e => { setPin(e.target.value.replace(/\D/g, '')); setErr('') }}
              autoFocus
            />
            {err && <p style={{ color: colors.danger, fontSize: 13, margin: '-6px 0 10px' }}>{err}</p>}
            <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 16px' }}>
              Don't know your PIN? Ask the admin to reset it, or contact them directly to remove you.
            </p>
          </>
        ) : (
          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 16px' }}>This can't be undone.</p>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          <Btn variant="ghost" style={{ flex: 1 }} onClick={onCancel} disabled={loading}>Cancel</Btn>
          <button
            onClick={submit}
            disabled={loading || (needsPin && pin.length < 4)}
            style={{
              flex: 1,
              background: loading || (needsPin && pin.length < 4) ? colors.pitchMid : colors.danger,
              color: loading || (needsPin && pin.length < 4) ? colors.muted : '#fff',
              border: 'none', borderRadius: 10, padding: '13px 0',
              fontWeight: 700, fontSize: 15,
              cursor: loading || (needsPin && pin.length < 4) ? 'not-allowed' : 'pointer',
              opacity: needsPin && pin.length < 4 ? 0.5 : 1,
              transition: 'all 0.2s',
            }}
          >
            {loading ? 'Leaving…' : needsPin && pin.length < 4 ? 'Enter PIN first' : 'Leave'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Player status banner (shown at TOP of confirmed game page) ───────────────
function PlayerStatusBanner({ poll, myEntry, onWaitlist, profile, name, loading, setLoading, setToast, setPoll }) {
  const { teamA = [], teamB = [] } = poll.teams || {}
  const myName = myEntry?.name || profile?.name || name
  const noSplit = poll.no_team_split || false
  const myTeam = !noSplit && myName
    ? teamA.some(p => p.name === myName) ? 'A' : teamB.some(p => p.name === myName) ? 'B' : null
    : null
  const nameA = poll.team_a_name || 'Team A'
  const nameB = poll.team_b_name || 'Team B'

  if (!myEntry) return null

  return (
    <Card>
      <div style={{ textAlign: 'center', padding: '10px 0 4px' }}>
        <div style={{ fontSize: 32, marginBottom: 8 }}>{myEntry.tentative ? '⚡' : onWaitlist ? '⏳' : '✅'}</div>
        <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>
          {myEntry.tentative ? "You're listed as tentative" : onWaitlist ? "You're on the standby queue" : "You're in the squad!"}
        </div>
        <p style={{ color: colors.muted, fontSize: 13 }}>
          {myEntry.tentative ? "Tap below to confirm you can make it." : onWaitlist ? "You'll be notified if a spot opens." : 'See you on the pitch!'}
        </p>
        {myEntry.tentative && (
          <button
            onClick={async () => {
              setLoading(true)
              try {
                const res = await apiFetch(`/api/poll/${poll.id}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ name: myEntry.name, slots: [], tentative: false, playerId: profile?.id || myEntry.playerId || null, positions: profile?.positions || [], guests: 0 }),
                })
                const data = await res.json()
                if (!res.ok) throw new Error(data.error)
                setPoll(data)
                setToast("You're confirmed! See you on the pitch ⚽")
                setTimeout(() => setToast(''), 3000)
              } catch (e) {
                setToast(e.message || 'Something went wrong')
              } finally {
                setLoading(false)
              }
            }}
            disabled={loading}
            style={{ background: '#22c55e', color: '#fff', border: 'none', borderRadius: 8, padding: '10px 20px', fontWeight: 700, fontSize: 15, cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.7 : 1, width: '100%', marginTop: 10 }}
          >
            ⚽ I can make it — confirm me
          </button>
        )}
        {!myEntry.tentative && !onWaitlist && myTeam && (
          <div style={{
            margin: '12px -4px 4px',
            borderRadius: 12,
            padding: '14px 16px',
            background: myTeam === 'A'
              ? 'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.06) 100%)'
              : 'linear-gradient(135deg, rgba(239,68,68,0.22) 0%, rgba(239,68,68,0.10) 100%)',
            border: `2px solid ${myTeam === 'A' ? 'rgba(255,255,255,0.35)' : 'rgba(239,68,68,0.5)'}`,
            textAlign: 'center',
          }}>
            <div style={{ fontSize: 32, marginBottom: 4 }}>{myTeam === 'A' ? '⚪' : '🎨'}</div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: myTeam === 'A' ? 'rgba(255,255,255,0.6)' : 'rgba(239,68,68,0.8)', marginBottom: 2 }}>
              Your team
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: '-0.5px', color: myTeam === 'A' ? '#fff' : '#ef4444' }}>
              {myTeam === 'A' ? nameA : nameB}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: myTeam === 'A' ? 'rgba(255,255,255,0.55)' : 'rgba(239,68,68,0.7)', marginTop: 2 }}>
              {myTeam === 'A' ? '⚪ Wear white' : <span>🎨 Wear <RainbowColors /></span>}
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}

// ── Waitlist card (shown below confirmed game) ────────────────────────────────
function WaitlistCard({ poll, waitlist, myEntry, onWaitlist, name, setName, profile, loading, setLoading, setToast, setPoll }) {
  const handleJoinWaitlist = async () => {
    if (!name.trim()) return
    setLoading(true)
    try {
      const res = await apiFetch(`/api/poll/${poll.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), slots: [], playerId: profile?.id || null, positions: profile?.positions || [], guests: 0 }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPoll(data)
      setToast("You've joined the waitlist!")
      setTimeout(() => setToast(''), 2500)
    } catch (e) {
      setToast(e.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const [showLeaveModal, setShowLeaveModal] = useState(false)

  const handleLeave = async (pin) => {
    if (!myEntry) return
    setLoading(true)
    try {
      const res = await fetch(`/api/poll/${poll.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: myEntry.name, pin: pin || undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPoll(data)
      setShowLeaveModal(false)
      if (!myEntry.playerId) localStorage.removeItem(`pitchup_vote_${poll.id}`)
      setToast(onWaitlist ? "You've left the waitlist" : "You've left the game")
      setTimeout(() => setToast(''), 2500)
    } catch (e) {
      setToast(e.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {(() => {
        const inTeams = new Set([...(poll.teams?.teamA || []), ...(poll.teams?.teamB || [])].map(p => p.name.toLowerCase()))
        const displayWaitlist = waitlist.filter(p => !inTeams.has(p.name.toLowerCase()))
        if (displayWaitlist.length === 0) return null
        const isConfirmedGame = poll.status === 'confirmed'
        return (
          <Card>
            <Label>{isConfirmedGame ? '🟡 Standby Queue' : 'Waiting list ⏳'}</Label>
            <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
              {isConfirmedGame
                ? 'Admin will add you to the team if a spot opens. Priority goes in order below.'
                : 'These players will be promoted automatically if someone drops out.'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {displayWaitlist.map((p, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {isConfirmedGame && (
                    <span style={{ fontSize: 11, fontWeight: 800, color: colors.muted, background: 'rgba(255,255,255,0.06)', borderRadius: 6, padding: '1px 6px', minWidth: 24, textAlign: 'center' }}>
                      #{i + 1}
                    </span>
                  )}
                  <PlayerChip name={p.name} color={colors.cardYellow} avatar={p.avatar_url}
                    meta={p.guests ? `+${p.guests} guest${p.guests > 1 ? 's' : ''}` : undefined} />
                </div>
              ))}
            </div>
          </Card>
        )
      })()}
      {myEntry ? (
        <Card>
          {poll.teams_locked && !onWaitlist && !myEntry?.tentative ? (
            <p style={{ color: colors.muted, fontSize: 13, textAlign: 'center', margin: 0 }}>
              🔐 Teams are locked — contact the admin if you can't make it.
            </p>
          ) : (
            <Btn small variant="ghost" onClick={() => setShowLeaveModal(true)} disabled={loading}>
              {onWaitlist ? 'Leave waitlist' : "Can't make it — leave game"}
            </Btn>
          )}
        </Card>
      ) : (
        <Card>
          <Label>{poll.status === 'confirmed' ? '🟡 Join the standby queue' : 'Join the waitlist'}</Label>
          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 12px' }}>
            {poll.status === 'confirmed'
              ? "Game is confirmed — join the standby queue and admin will add you to the team if a spot opens."
              : "The game is full, but you can join the waitlist — you'll be promoted automatically if a spot opens up."}
          </p>
          {profile ? (
            <p style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>
              Joining as <strong style={{ color: colors.white }}>{profile.name}</strong>
            </p>
          ) : (
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="Your name (required to send)" />
          )}
          <Btn onClick={handleJoinWaitlist} disabled={!name.trim() || loading}>
            {loading ? 'Joining...' : '⏳ Join waitlist'}
          </Btn>
        </Card>
      )}
      {showLeaveModal && (
        <LeaveModal
          label={onWaitlist ? 'Leave the waitlist?' : "Can't make it?"}
          needsPin={!!myEntry?.playerId}
          onConfirm={handleLeave}
          onCancel={() => setShowLeaveModal(false)}
          loading={loading}
        />
      )}
    </>
  )
}

// ── Match comments ────────────────────────────────────────────────────────────
const REACTIONS = ['⚽', '🔥', '👏', '😂', '💪']

function renderMentions(text) {
  const parts = text.split(/(@\w+)/g)
  return parts.map((part, i) =>
    /^@\w+$/.test(part)
      ? <span key={i} style={{ color: colors.accent, fontWeight: 700 }}>{part}</span>
      : part
  )
}

function Comments({ poll, profileName }) {
  const [comments, setComments] = useState(poll.comments || [])
  const [text, setText] = useState('')
  const [name, setName] = useState(profileName || '')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)

  // Profile loads async — sync name when it arrives
  useEffect(() => {
    if (profileName && !name) setName(profileName)
  }, [profileName])

  // Live updates via Supabase Realtime
  useEffect(() => {
    const channel = supabase
      .channel(`poll-chat-${poll.id}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'polls',
        filter: `id=eq.${poll.id}`,
      }, (payload) => {
        if (payload.new?.comments) setComments(payload.new.comments)
      })
      .subscribe()
    // Private games aren't readable through Realtime (the database keeps them
    // off limits to the public key), so their chat refreshes by polling.
    let timer = null
    if (poll.visibility === 'groups') {
      timer = setInterval(() => {
        fetch(`/api/poll/${poll.id}`)
          .then(res => res.ok ? res.json() : null)
          .then(data => { if (data?.comments) setComments(data.comments) })
          .catch(() => {})
      }, 12000)
    }
    return () => { supabase.removeChannel(channel); if (timer) clearInterval(timer) }
  }, [poll.id, poll.visibility])

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [comments.length])

  async function submit(e) {
    e.preventDefault()
    if (!text.trim() || !name.trim()) return
    setLoading(true)
    try {
      const res = await apiFetch(`/api/poll/${poll.id}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, text }),
      })
      if (res.ok) {
        const updated = await res.json()
        setComments(updated)
        setText('')
      }
    } finally {
      setLoading(false)
    }
  }

  async function react(commentIndex, emoji) {
    if (!name.trim()) return
    // Optimistic update
    setComments(prev => {
      const next = [...prev]
      const c = { ...next[commentIndex] }
      const reactions = { ...(c.reactions || {}) }
      const reactors = reactions[emoji] || []
      const nameLc = name.trim().toLowerCase()
      const already = reactors.some(r => r.toLowerCase() === nameLc)
      reactions[emoji] = already
        ? reactors.filter(r => r.toLowerCase() !== nameLc)
        : [...reactors, name.trim()]
      if (reactions[emoji].length === 0) delete reactions[emoji]
      c.reactions = reactions
      next[commentIndex] = c
      return next
    })
    try {
      const res = await apiFetch(`/api/poll/${poll.id}/react`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), commentIndex, emoji }),
      })
      if (res.ok) setComments(await res.json())
    } catch {}
  }

  function formatTs(ts) {
    const d = new Date(ts)
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  }

  return (
    <Card>
      <Label>💬 Match chat</Label>
      {comments.length === 0 && (
        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 12px' }}>No messages yet — be the first!</p>
      )}
      {comments.map((c, i) => {
        const hasAnyReaction = c.reactions && Object.values(c.reactions).some(r => r.length > 0)
        return (
          <div key={i} style={{ marginBottom: 10, paddingBottom: 10, borderBottom: i < comments.length - 1 ? `1px solid ${colors.grass}22` : 'none' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: colors.accent }}>{c.name}</span>
              <span style={{ fontSize: 11, color: colors.muted }}>{formatTs(c.ts)}</span>
            </div>
            <div style={{ fontSize: 13, color: colors.white, lineHeight: 1.5 }}>{renderMentions(c.text)}</div>
            {/* Reaction strip */}
            <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
              {REACTIONS.map(emoji => {
                const reactors = c.reactions?.[emoji] || []
                const reacted = name.trim() && reactors.some(r => r.toLowerCase() === name.trim().toLowerCase())
                const hasCount = reactors.length > 0
                if (!hasAnyReaction && !name.trim()) return null
                return (
                  <button
                    key={emoji}
                    onClick={() => react(i, emoji)}
                    title={reactors.length ? reactors.join(', ') : undefined}
                    style={{
                      background: reacted ? `${colors.accent}22` : 'rgba(255,255,255,0.04)',
                      border: `1px solid ${reacted ? colors.accent + '44' : 'rgba(255,255,255,0.1)'}`,
                      borderRadius: 20,
                      padding: '2px 7px',
                      fontSize: 15,
                      lineHeight: 1.4,
                      cursor: name.trim() ? 'pointer' : 'default',
                      color: reacted ? colors.accent : colors.muted,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      opacity: hasCount ? 1 : 0.35,
                      transition: 'all 0.15s',
                    }}
                  >
                    {emoji}
                    {hasCount && (
                      <span style={{ fontSize: 11, fontWeight: 700 }}>{reactors.length}</span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
      <div ref={bottomRef} />
      <form onSubmit={submit} style={{ marginTop: 8 }}>
        {!name.trim() && (
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Your name (required to send or react)"
            style={{ width: '100%', background: colors.pitchMid, border: `1px solid ${colors.grass}33`, color: colors.white, borderRadius: 8, padding: '8px 12px', fontSize: 13, marginBottom: 8, boxSizing: 'border-box' }}
          />
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Say something… (@name to notify)"
            maxLength={280}
            style={{ flex: 1, background: colors.pitchMid, border: `1px solid ${colors.grass}33`, color: colors.white, borderRadius: 8, padding: '8px 12px', fontSize: 13 }}
          />
          <button
            type="submit"
            disabled={loading || !text.trim() || !name.trim()}
            style={{ background: colors.accent, color: colors.pitch, border: 'none', borderRadius: 8, padding: '8px 14px', fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: (text.trim() && name.trim()) ? 1 : 0.5 }}
          >
            Send
          </button>
        </div>
      </form>
    </Card>
  )
}

// ── Confirmed game opt-out (name-only voters who have no saved profile) ──────
function ConfirmedOptOut({ poll, loading, setLoading, setToast, setPoll }) {
  const [open, setOpen] = useState(false)
  const [inputName, setInputName] = useState('')

  const active = getActivePlayers(poll)
  // Use poll.teams membership for confirmed games so no-shows (removed from teams
  // but still in poll.players) can't trigger a leave + team regen
  const teamMembers = poll.status === 'confirmed' && poll.teams
    ? [...(poll.teams.teamA || []), ...(poll.teams.teamB || [])].filter(p => !p.isGuest)
    : active
  const match = inputName.trim()
    ? teamMembers.find(p => p.name.toLowerCase() === inputName.trim().toLowerCase())
    : null
  const notFound = inputName.trim().length > 1 && !match

  const leave = async () => {
    if (!match) return
    if (!window.confirm(`Remove ${match.name} from the squad? If there's a waitlist, the next player will be promoted automatically.`)) return
    setLoading(true)
    try {
      const res = await fetch(`/api/poll/${poll.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: match.name }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPoll(data)
      setToast("You've left the game — sorry to miss you 👋")
      setTimeout(() => setToast(''), 3500)
      setOpen(false)
    } catch (e) {
      setToast(e.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  if (!open) {
    return (
      <div style={{ textAlign: 'center', margin: '-4px 0 16px' }}>
        <button
          onClick={() => setOpen(true)}
          style={{ background: 'none', border: 'none', color: colors.muted, fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}
        >
          Can't make it anymore?
        </button>
      </div>
    )
  }

  return (
    <Card style={{ borderColor: 'rgba(239,68,68,0.2)' }}>
      <Label>Can't make it?</Label>
      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
        Enter the name you signed up with to remove yourself from the squad.
        {active.length > 0 && ' The next player on the waitlist will be promoted automatically.'}
      </p>
      <Input
        value={inputName}
        onChange={e => setInputName(e.target.value)}
        placeholder="Your name..."
        autoFocus
      />
      {notFound && (
        <p style={{ color: colors.muted, fontSize: 13, margin: '-4px 0 8px' }}>
          "{inputName}" isn't in the active squad.
        </p>
      )}
      {match && (
        <>
          <p style={{ color: colors.grassLight, fontSize: 13, margin: '0 0 12px' }}>
            ✓ Found you — {match.name}
          </p>
          <Btn variant="danger" full onClick={leave} disabled={loading}>
            {loading ? 'Removing...' : "I can't make it — remove me from the squad"}
          </Btn>
        </>
      )}
      <button
        onClick={() => { setOpen(false); setInputName('') }}
        style={{ background: 'none', border: 'none', color: colors.muted, fontSize: 13, cursor: 'pointer', marginTop: 10, display: 'block' }}
      >
        Cancel
      </button>
    </Card>
  )
}

// ── Rainbow "Colors" label ────────────────────────────────────────────────────
const RAINBOW = ['#ef4444', '#f97316', '#fbbf24', '#4ade80', '#60a5fa', '#a78bfa']
function RainbowColors() {
  return (
    <span>{'Colors'.split('').map((ch, i) => (
      <span key={i} style={{ color: RAINBOW[i] }}>{ch}</span>
    ))}</span>
  )
}

// ── Confirmed game view ───────────────────────────────────────────────────────
function GameConfirmed({ poll, profile, setToast }) {
  const [copied, setCopied] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [resultSharing, setResultSharing] = useState(false)
  const noSplit = poll.no_team_split || false
  const { teamA = [], teamB = [] } = poll.teams || {}
  const squad = noSplit ? [...teamA, ...teamB].filter(p => !p.isGuest) : []
  const nameA = poll.team_a_name || 'Team A'
  const nameB = poll.team_b_name || 'Team B'
  const gameTime = formatSlot(poll.game_time)
  const confirmedCount = [...teamA, ...teamB].length

  // Team balance stats — shown so players can see for themselves the teams
  // are fair, without needing to ask the admin.
  const teamStats = (team) => {
    const real = team.filter(p => !p.isGuest)
    const avgAge = teamAvgYear(real) ? Math.round(new Date().getFullYear() - teamAvgYear(real)) : null
    const rated = real.filter(p => p.skill_rating != null)
    const avgSkill = rated.length ? (rated.reduce((s, p) => s + p.skill_rating, 0) / rated.length).toFixed(1) : null
    return { avgAge, avgSkill }
  }
  const statsA = teamStats(teamA)
  const statsB = teamStats(teamB)
  const whatsappText = noSplit ? [
    `⚽ *Game is ON!* ${confirmedCount} players confirmed.`,
    ``,
    `📅 ${gameTime}`,
    `📍 ${poll.location}`,
    poll.opponent ? `🆚 vs ${poll.opponent}` : '',
    ``,
    `👥 *Squad*: ${squad.map(p => p.name).join(', ')}`,
    ``,
    `See you on the pitch! 🏃`,
  ].filter(l => l !== undefined).join('\n') : [
    `⚽ *Game is ON!* ${confirmedCount} players confirmed.`,
    ``,
    `📅 ${gameTime}`,
    `📍 ${poll.location}`,
    ``,
    `⚪ *${nameA}*: ${teamA.map(p => p.name).join(', ')}`,
    `🎨 *${nameB}*: ${teamB.map(p => p.name).join(', ')}`,
    ``,
    `See you on the pitch! 🏃`,
  ].join('\n')

  const generateTeamCanvas = () => {
    const W = 800
    const CHIP_H = 52, CHIP_GAP = 10, COL_PAD = 24
    const playerRows = noSplit ? Math.ceil(squad.length / 2) : Math.max(teamA.length, teamB.length)
    const H = Math.max(480, 160 + playerRows * (CHIP_H + CHIP_GAP) + 80)
    const canvas = document.createElement('canvas')
    canvas.width = W; canvas.height = H
    const ctx = canvas.getContext('2d')
    const mid = W / 2
    const RAINBOW_C = ['#ef4444', '#f97316', '#fbbf24', '#4ade80', '#60a5fa', '#a78bfa']

    // helpers
    const pill = (x, y, w, h, r, fill, stroke) => {
      ctx.beginPath()
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y)
      ctx.quadraticCurveTo(x + w, y, x + w, y + r)
      ctx.lineTo(x + w, y + h - r)
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
      ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r)
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y)
      ctx.closePath()
      if (fill) { ctx.fillStyle = fill; ctx.fill() }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke() }
    }

    const avatarCircle = (name, cx, cy, r) => {
      const hue = [...(name || '')].reduce((h, c) => h + c.charCodeAt(0), 0) % 360
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fillStyle = `hsl(${hue},40%,32%)`; ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.font = `bold ${r * 0.78}px system-ui, sans-serif`
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText((name || '?').slice(0, 2).toUpperCase(), cx, cy)
      ctx.textBaseline = 'alphabetic'
    }

    const rainbowText = (text, x, y, font) => {
      ctx.font = font; ctx.textAlign = 'left'
      let cx = x
      ;[...text].forEach((ch, i) => {
        ctx.fillStyle = RAINBOW_C[i % RAINBOW_C.length]
        ctx.fillText(ch, cx, y)
        cx += ctx.measureText(ch).width
      })
    }

    // ── Background ──
    const grad = ctx.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#0d1529'); grad.addColorStop(1, '#0a1020')
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H)

    // ── Header ──
    ctx.fillStyle = 'rgba(255,255,255,0.04)'
    ctx.fillRect(0, 0, W, 112)
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(0, 112); ctx.lineTo(W, 112); ctx.stroke()

    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = '#4ade80'; ctx.font = 'bold 12px system-ui, sans-serif'
    ctx.fillText('GAME DAY  ·  WHITES VS COLORS', mid, 26)

    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 32px system-ui, sans-serif'
    ctx.fillText(poll.title, mid, 68)

    ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.font = '14px system-ui, sans-serif'
    ctx.fillText(`${gameTime}   ·   ${poll.location}`, mid, 96)

    if (noSplit) {
      // Squad in two columns
      const half = Math.ceil(squad.length / 2)
      ;[0, 1].forEach(col => {
        const players = col === 0 ? squad.slice(0, half) : squad.slice(half)
        const colX = col === 0 ? COL_PAD : mid + COL_PAD
        const colW = mid - COL_PAD * 2
        players.forEach((p, i) => {
          const cy = 128 + i * (CHIP_H + CHIP_GAP)
          pill(colX, cy, colW, CHIP_H, CHIP_H / 2, 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0.10)')
          avatarCircle(p.name, colX + CHIP_H / 2, cy + CHIP_H / 2, CHIP_H / 2 - 6)
          ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.font = 'bold 14px system-ui, sans-serif'
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
          ctx.fillText(p.name, colX + CHIP_H + 6, cy + CHIP_H / 2)
          ctx.textBaseline = 'alphabetic'
        })
      })
    } else {
      // Two team columns
      const colW = mid - COL_PAD * 2

      // ── Team A column ──
      const aX = COL_PAD
      ctx.fillStyle = '#f5f5f5'; ctx.font = 'bold 16px system-ui, sans-serif'
      ctx.textAlign = 'left'; ctx.fillText(nameA.toUpperCase(), aX, 136)
      ctx.fillStyle = 'rgba(255,255,255,0.38)'; ctx.font = '12px system-ui, sans-serif'
      ctx.fillText('⚪ Wear white', aX, 154)

      teamA.forEach((p, i) => {
        const cy = 168 + i * (CHIP_H + CHIP_GAP)
        pill(aX, cy, colW, CHIP_H, CHIP_H / 2, 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0.12)')
        avatarCircle(p.name, aX + CHIP_H / 2, cy + CHIP_H / 2, CHIP_H / 2 - 6)
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = 'bold 14px system-ui, sans-serif'
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
        ctx.fillText(p.name, aX + CHIP_H + 6, cy + CHIP_H / 2)
        ctx.textBaseline = 'alphabetic'
      })

      // ── Team B column ──
      const bX = mid + COL_PAD
      // Rainbow team name
      ctx.font = 'bold 16px system-ui, sans-serif'
      rainbowText(nameB.toUpperCase(), bX, 136, 'bold 16px system-ui, sans-serif')
      ctx.fillStyle = 'rgba(255,255,255,0.38)'; ctx.font = '12px system-ui, sans-serif'
      ctx.textAlign = 'left'; ctx.fillText('🎨 Wear colors', bX, 154)

      teamB.forEach((p, i) => {
        const cy = 168 + i * (CHIP_H + CHIP_GAP)
        pill(bX, cy, colW, CHIP_H, CHIP_H / 2, 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.10)')
        avatarCircle(p.name, bX + CHIP_H / 2, cy + CHIP_H / 2, CHIP_H / 2 - 6)
        // Rainbow letters for player name
        ctx.textBaseline = 'middle'
        rainbowText(p.name, bX + CHIP_H + 6, cy + CHIP_H / 2, 'bold 14px system-ui, sans-serif')
        ctx.textBaseline = 'alphabetic'
      })
    }

    // ── Footer ──
    ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fillRect(0, H - 36, W, 36)
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.font = '11px system-ui, sans-serif'
    ctx.textAlign = 'center'; ctx.fillText('pitchup-soccer.vercel.app', mid, H - 12)

    return canvas
  }

  const shareTeamCard = () => {
    setSharing(true)
    try {
      const canvas = generateTeamCanvas()
      canvas.toBlob(async (blob) => {
        const file = new File([blob], 'pitchup-teams.png', { type: 'image/png' })
        try {
          if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], text: whatsappText })
          } else {
            await navigator.clipboard?.writeText(whatsappText)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }
        } catch {
          // user cancelled share — no-op
        } finally {
          setSharing(false)
        }
      }, 'image/png')
    } catch {
      setSharing(false)
    }
  }

  const generateResultCanvas = () => {
    const W = 800
    const allGoals = poll.goals || []
    const mvpVotes = poll.mvp_votes || []
    const counts = {}
    mvpVotes.forEach(v => { counts[v.votedFor] = (counts[v.votedFor] || 0) + 1 })
    const mvpWinner = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || null
    const hasMvp = mvpWinner && counts[mvpWinner] >= 1
    const goalLines = noSplit
      ? allGoals.length ? [allGoals.map(g => g.name + (g.assist ? ` (↗ ${g.assist})` : '')).join(', ')] : []
      : ['A', 'B'].flatMap(team => {
          const tg = allGoals.filter(g => g.team === team)
          return tg.length ? [`${team === 'A' ? '⚪' : '🎨'} ${tg.map(g => g.name + (g.assist ? ` (↗${g.assist})` : '')).join(', ')}`] : []
        })
    const H = 320 + goalLines.length * 26 + (hasMvp ? 52 : 0)
    const canvas = document.createElement('canvas')
    canvas.width = W; canvas.height = H
    const ctx = canvas.getContext('2d')
    const mid = W / 2
    const RAINBOW_C = ['#ef4444', '#f97316', '#fbbf24', '#4ade80', '#60a5fa', '#a78bfa']

    // background
    const grad = ctx.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#0d1529'); grad.addColorStop(1, '#0a1020')
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H)

    // header band
    ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fillRect(0, 0, W, 54)
    ctx.fillStyle = '#4ade80'; ctx.font = 'bold 12px system-ui, sans-serif'
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText('MATCH RESULT  ·  PITCHUP', mid, 28)
    ctx.textBaseline = 'alphabetic'

    // title
    ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = '14px system-ui, sans-serif'
    ctx.fillText(poll.title, mid, 84)

    // score
    const scoreA = poll.score_a ?? 0
    const scoreB = poll.score_b ?? 0
    const winnerA = scoreA > scoreB, winnerB = scoreB > scoreA
    ctx.font = 'bold 80px system-ui, sans-serif'
    ctx.fillStyle = winnerA ? '#ffffff' : 'rgba(255,255,255,0.38)'
    ctx.textAlign = 'right'; ctx.fillText(String(scoreA), mid - 28, 178)
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.font = 'bold 40px system-ui, sans-serif'
    ctx.textAlign = 'center'; ctx.fillText('—', mid, 170)
    ctx.font = 'bold 80px system-ui, sans-serif'
    ctx.fillStyle = winnerB ? '#ffffff' : 'rgba(255,255,255,0.38)'
    ctx.textAlign = 'left'; ctx.fillText(String(scoreB), mid + 28, 178)

    // result label
    const label = noSplit
      ? scoreA > scoreB ? '🏆 Win!' : scoreA === scoreB ? 'Draw' : '💪 Good effort'
      : scoreA > scoreB ? `⚪ ${poll.team_a_name || 'Whites'} win` : scoreB > scoreA ? `🎨 ${poll.team_b_name || 'Colors'} win` : 'Draw'
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = 'bold 16px system-ui, sans-serif'
    ctx.textAlign = 'center'; ctx.fillText(label, mid, 208)

    // goal scorers
    let y = 244
    if (allGoals.length > 0) {
      ctx.fillStyle = '#4ade8066'; ctx.font = 'bold 11px system-ui, sans-serif'
      ctx.fillText('⚽ GOAL SCORERS', mid, y); y += 22
      ctx.font = '14px system-ui, sans-serif'
      goalLines.forEach(line => {
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillText(line, mid, y); y += 26
      })
    }

    // MVP
    if (hasMvp) {
      y += 6
      ctx.fillStyle = '#f59e0b'; ctx.font = 'bold 13px system-ui, sans-serif'
      // rainbow letters for MVP name
      const prefix = '⭐ Man of the Match: '
      ctx.fillText(prefix, mid, y)
      const prefixW = ctx.measureText(prefix).width
      const nameStart = mid - prefixW / 2 + prefixW
      const nameStartLeft = mid - (ctx.measureText(prefix + mvpWinner).width) / 2 + prefixW
      ctx.font = 'bold 13px system-ui, sans-serif'
      let cx = nameStartLeft
      ;[...mvpWinner].forEach((ch, i) => {
        ctx.fillStyle = RAINBOW_C[i % RAINBOW_C.length]
        ctx.textAlign = 'left'; ctx.fillText(ch, cx, y)
        cx += ctx.measureText(ch).width
      })
      ctx.textAlign = 'center'
      y += 22
      ctx.fillStyle = 'rgba(245,158,11,0.55)'; ctx.font = '11px system-ui, sans-serif'
      ctx.fillText(`${counts[mvpWinner]} vote${counts[mvpWinner] !== 1 ? 's' : ''}`, mid, y)
    }

    // footer
    ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fillRect(0, H - 32, W, 32)
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.font = '11px system-ui, sans-serif'
    ctx.textAlign = 'center'; ctx.fillText('pitchup-soccer.vercel.app', mid, H - 10)

    return canvas
  }

  const shareResultCard = () => {
    if (poll.score_a == null) return
    setResultSharing(true)
    try {
      const canvas = generateResultCanvas()
      canvas.toBlob(async (blob) => {
        const file = new File([blob], 'pitchup-result.png', { type: 'image/png' })
        const scoreA = poll.score_a, scoreB = poll.score_b
        const resultLabel = noSplit
          ? scoreA > scoreB ? 'Win! 🏆' : scoreA === scoreB ? 'Draw' : 'Loss'
          : scoreA > scoreB ? `${poll.team_a_name || 'Whites'} win` : scoreB > scoreA ? `${poll.team_b_name || 'Colors'} win` : 'Draw'
        const text = `${poll.title} — ${scoreA}–${scoreB} ${resultLabel}`
        try {
          if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], text })
          } else {
            await navigator.clipboard?.writeText(text)
          }
        } catch { /* user cancelled */ } finally { setResultSharing(false) }
      }, 'image/png')
    } catch { setResultSharing(false) }
  }

  return (
    <div>
      <Card highlight>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <Label>Game confirmed 🎉</Label>
            <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 4px', letterSpacing: '-0.5px', color: colors.accent }}>
              {poll.title}
            </h1>
          </div>
          <SharePollLink poll={poll} inviteText={`${poll.title} is on at ${poll.location} — ${gameTime}. See you there!`} setToast={setToast} />
        </div>
        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 8px' }}>{poll.location}</p>
        <div style={{ marginBottom: 12 }}>
          <VenueInfo location={poll.location} />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Pill color={colors.accent}>📅 {gameTime}</Pill>
          <Pill color={colors.grassLight}>👥 {[...teamA, ...teamB].length} players</Pill>
          {poll.teams_locked && <Pill color={colors.grassLight}>🔐 Locked</Pill>}
        </div>
        {poll.notes && (
          <div style={{ background: colors.pitchMid, borderRadius: 8, padding: '8px 12px', marginTop: 12, fontSize: 13, color: colors.white }}>
            📋 {poll.notes}
          </div>
        )}
      </Card>

      <Card>
        {poll.score_a != null && poll.score_b != null ? (
          <div style={{ textAlign: 'center', margin: '0 0 20px' }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: colors.muted, marginBottom: 6 }}>
              Final score
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
              <div style={{ textAlign: 'center' }}>
                <span style={{ fontSize: 32, fontWeight: 900, color: poll.score_a > poll.score_b ? colors.grassLight : colors.muted }}>{poll.score_a}</span>
                {noSplit && <div style={{ fontSize: 11, color: colors.muted, marginTop: 2 }}>Us</div>}
              </div>
              <span style={{ fontSize: 16, fontWeight: 700, color: colors.muted }}>—</span>
              <div style={{ textAlign: 'center' }}>
                <span style={{ fontSize: 32, fontWeight: 900, color: poll.score_b > poll.score_a ? colors.teamB : colors.muted }}>{poll.score_b}</span>
                {noSplit && <div style={{ fontSize: 11, color: colors.muted, marginTop: 2 }}>{poll.opponent || 'Them'}</div>}
              </div>
            </div>
            <div style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>
              {noSplit
                ? poll.score_a === poll.score_b ? 'Draw' : poll.score_a > poll.score_b ? '🏆 Win!' : '💪 Good effort'
                : poll.score_a === poll.score_b ? 'Draw' : poll.score_a > poll.score_b ? `⚪ ${nameA} wins` : `🎨 ${nameB} wins`}
            </div>
          </div>
        ) : noSplit ? (
          <div style={{ textAlign: 'center', fontWeight: 900, fontSize: 32, color: colors.accent, letterSpacing: '0.1em', margin: '0 0 20px', textShadow: `0 0 20px ${colors.accent}66` }}>
            {poll.opponent ? `vs ${poll.opponent}` : 'VS'}
          </div>
        ) : null}
        {(poll.goals || []).length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: colors.muted, fontWeight: 600, letterSpacing: '0.08em', marginBottom: 8 }}>
              ⚽ GOAL SCORERS
            </div>
            {noSplit ? (
              <div style={{ fontSize: 13 }}>
                {(poll.goals || []).map((g, i) => (
                  <span key={i}>
                    {i > 0 && ', '}
                    {g.name}
                    {g.assist && <span style={{ color: colors.muted, fontWeight: 400 }}> (↗ {g.assist})</span>}
                  </span>
                ))}
              </div>
            ) : (
              ['A', 'B'].map(team => {
                const teamGoals = (poll.goals || []).filter(g => g.team === team)
                if (!teamGoals.length) return null
                return (
                  <div key={team} style={{ fontSize: 13, marginBottom: 4 }}>
                    <span style={{ color: team === 'A' ? colors.teamA : colors.teamB, fontWeight: 700, marginRight: 6 }}>
                      {team === 'A' ? '⚪' : '🎨'}
                    </span>
                    {teamGoals.map((g, i) => (
                      <span key={i}>
                        {i > 0 && ', '}
                        {g.name}
                        {g.assist && <span style={{ color: colors.muted, fontWeight: 400 }}> (↗ {g.assist})</span>}
                      </span>
                    ))}
                  </div>
                )
              })
            )}
          </div>
        )}
        {!noSplit && (
          <TeamFormationPitch teamA={teamA} teamB={teamB} nameA={nameA} nameB={nameB} myName={profile?.name} />
        )}
        {noSplit ? (
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.grassLight, marginBottom: 8 }}>
              👥 Squad
            </div>
            <PositionSummary players={squad} />
            <div style={{ display: 'flex', flexWrap: 'wrap' }}>
              {squad.map((p, i) => (
                <div key={i} style={{ marginBottom: 4, marginRight: 4 }}>
                  <PlayerChip name={p.name} color={colors.grassLight} avatar={p.avatar_url} />
                </div>
              ))}
            </div>
          </div>
        ) : (
        <div style={{ display: 'flex', gap: 16 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.teamA, marginBottom: 2 }}>
              {nameA}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginBottom: 2 }}>⚪ White</div>
            {(statsA.avgSkill || statsA.avgAge) && (
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginBottom: 8 }}>
                {statsA.avgSkill && <span>⭐ {statsA.avgSkill} avg</span>}
                {statsA.avgSkill && statsA.avgAge && ' · '}
                {statsA.avgAge && <span>~{statsA.avgAge}y avg age</span>}
              </div>
            )}
            <PositionSummary players={teamA} />
            {teamA.map((p, i) => {
              const isMe = p.name === profile?.name
              return (
                <div key={i} style={{ display: 'flex', marginBottom: 5 }}>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    background: isMe ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.1)',
                    border: `${isMe ? '2px' : '1.5px'} solid ${isMe ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.38)'}`,
                    borderRadius: 999, padding: '4px 10px 4px 4px',
                    fontSize: 13, fontWeight: isMe ? 800 : 600, color: '#fff', margin: 2,
                    boxShadow: isMe ? '0 0 8px rgba(255,255,255,0.25)' : 'none',
                  }}>
                    <Avatar name={p.name} src={p.avatar_url} size={22} />
                    {p.name}
                    {isMe && <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', background: 'rgba(255,255,255,0.2)', color: '#fff', borderRadius: 4, padding: '1px 5px' }}>YOU</span>}
                  </span>
                </div>
              )
            })}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.teamB, marginBottom: 2 }}>
              {nameB}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', marginBottom: 2 }}>🎨 <RainbowColors /></div>
            {(statsB.avgSkill || statsB.avgAge) && (
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginBottom: 8 }}>
                {statsB.avgSkill && <span>⭐ {statsB.avgSkill} avg</span>}
                {statsB.avgSkill && statsB.avgAge && ' · '}
                {statsB.avgAge && <span>~{statsB.avgAge}y avg age</span>}
              </div>
            )}
            <PositionSummary players={teamB} />
            {teamB.map((p, i) => {
              const isMe = p.name === profile?.name
              return (
                <div key={i} style={{ display: 'flex', marginBottom: 5 }}>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    background: isMe ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)',
                    border: `${isMe ? '2px' : '1.5px'} solid rgba(255,255,255,0.18)`,
                    borderRadius: 999, padding: '4px 10px 4px 4px',
                    fontSize: 13, fontWeight: isMe ? 800 : 600, margin: 2,
                  }}>
                    <Avatar name={p.name} src={p.avatar_url} size={22} />
                    <span style={{ letterSpacing: 0 }}>{[...p.name].map((ch, j) => (
                      <span key={j} style={{ color: RAINBOW[j % RAINBOW.length] }}>{ch}</span>
                    ))}</span>
                    {isMe && <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', background: 'rgba(255,255,255,0.1)', color: RAINBOW[0], borderRadius: 4, padding: '1px 5px' }}>YOU</span>}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
        )}

        {/* Share block */}
        <div style={{ marginTop: 20, background: colors.pitchMid, borderRadius: 8, padding: '12px 14px' }}>
          <div style={{ fontSize: 11, color: colors.muted, fontWeight: 600, marginBottom: 8 }}>📤 SHARE TEAMS</div>
          <pre style={{ fontSize: 13, color: colors.muted, whiteSpace: 'pre-wrap', lineHeight: 1.6, fontFamily: 'inherit', margin: '0 0 10px', borderRadius: 6, background: colors.pitch, padding: '8px 10px' }}>
            {whatsappText}
          </pre>
          <button
            onClick={shareTeamCard}
            disabled={sharing}
            style={{
              background: sharing ? '#128C7E' : '#25D366',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              padding: '10px 16px',
              fontWeight: 700,
              fontSize: 13,
              cursor: sharing ? 'default' : 'pointer',
              width: '100%',
              marginBottom: 8,
              transition: 'background 0.2s',
            }}
          >
            {sharing ? 'Opening share…' : '📤 Share image + message'}
          </button>
          <button
            onClick={() => {
              navigator.clipboard?.writeText(whatsappText)
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            }}
            style={{
              background: copied ? colors.grass : 'transparent',
              color: copied ? colors.pitch : colors.muted,
              border: `1px solid ${colors.grass}44`,
              borderRadius: 8,
              padding: '8px 16px',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              width: '100%',
              transition: 'all 0.2s',
            }}
          >
            {copied ? '✓ Copied!' : '💬 Copy text only'}
          </button>
          {poll.score_a != null && (
            <button
              onClick={shareResultCard}
              disabled={resultSharing}
              style={{
                background: 'transparent',
                color: resultSharing ? colors.muted : colors.accent,
                border: `1px solid ${colors.accent}44`,
                borderRadius: 8,
                padding: '8px 16px',
                fontWeight: 700,
                fontSize: 13,
                cursor: resultSharing ? 'default' : 'pointer',
                width: '100%',
                marginTop: 8,
                transition: 'all 0.2s',
              }}
            >
              {resultSharing ? 'Generating…' : '🏆 Share result card'}
            </button>
          )}
        </div>
      </Card>
      <MvpVoting poll={poll} />
      <Comments poll={poll} profileName={profile?.name || null} />
    </div>
  )
}

// ── Draft team preview ────────────────────────────────────────────────────────
// Deterministic split by join order (stable across refreshes): even-index
// players go to Team A, odd-index to Team B.
function getDraftTeams(activePlayers) {
  return {
    teamA: activePlayers.filter((_, i) => i % 2 === 0),
    teamB: activePlayers.filter((_, i) => i % 2 !== 0),
  }
}

function DraftTeams({ poll, active }) {
  const noSplit = poll.no_team_split || false
  const expanded = expandWithGuests(active)
  const teams = poll.teams || getDraftTeams(expanded)
  const { teamA = [], teamB = [] } = teams
  const nameA = poll.team_a_name || 'Team A'
  const nameB = poll.team_b_name || 'Team B'
  const isConfirmed = poll.status === 'confirmed'

  if (noSplit) {
    const squad = isConfirmed ? [...teamA, ...teamB].filter(p => !p.isGuest) : expanded
    return (
      <Card>
        <Label>Squad</Label>
        {!isConfirmed && (
          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 14px' }}>
            No team split — everyone plays together as one squad.
          </p>
        )}
        <PositionSummary players={squad} />
        <div style={{ display: 'flex', flexWrap: 'wrap' }}>
          {squad.map((p, i) => (
            <div key={i} style={{ marginBottom: 4, marginRight: 4 }}>
              <PlayerChip name={p.name} color={colors.grassLight} avatar={p.avatar_url} />
            </div>
          ))}
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <Label>{isConfirmed ? 'Teams' : 'Draft teams — updates as players join'}</Label>
      {!isConfirmed && (
        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 14px' }}>
          These are provisional teams based on who's joined so far. Final balanced teams are set when the game is confirmed.
        </p>
      )}
      <div style={{ display: 'flex', gap: 16 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.teamA, marginBottom: 8 }}>
            {nameA}
          </div>
          <PositionSummary players={teamA} />
          {teamA.map((p, i) => (
            <div key={i} style={{ display: 'flex', marginBottom: 4 }}>
              <PlayerChip name={p.name} color={colors.teamA} avatar={p.avatar_url} />
            </div>
          ))}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.teamB, marginBottom: 8 }}>
            {nameB}
          </div>
          <PositionSummary players={teamB} />
          {teamB.map((p, i) => (
            <div key={i} style={{ display: 'flex', marginBottom: 4 }}>
              <PlayerChip name={p.name} color={colors.teamB} avatar={p.avatar_url} />
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

// ── Admin sticky bar (only shown when ?admin=1 in URL) ───────────────────────
function AdminBar({ poll, onUpdate }) {
  const [loading, setLoading] = useState(false)
  const [pw, setPw] = useState('')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem('pitchup_admin')
      if (raw) setPw(JSON.parse(raw).password || '')
    } catch {}
  }, [])

  if (!pw) return null

  async function doAction(action, extra = {}) {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/${poll.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pw}` },
        body: JSON.stringify({ action, ...extra }),
      })
      if (res.ok) { onUpdate(await res.json()); setOpen(false) }
    } finally { setLoading(false) }
  }

  const isOpen = poll.status === 'open'
  const isConfirmed = poll.status === 'confirmed'
  const isCancelled = poll.status === 'cancelled'
  const noSplit = poll.no_team_split || false

  const actionBtnStyle = {
    background: 'rgba(255,255,255,0.05)',
    color: colors.white,
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 10,
    padding: '10px 14px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    textAlign: 'left',
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    transition: 'background 0.15s',
  }

  return (
    <>
      {/* Backdrop to close on outside tap */}
      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 298 }}
        />
      )}

      {/* Popup panel — appears above the FAB */}
      {open && (
        <div style={{
          position: 'fixed',
          bottom: 106,
          right: 16,
          zIndex: 299,
          background: 'rgba(8, 18, 42, 0.97)',
          backdropFilter: 'blur(24px) saturate(160%)',
          WebkitBackdropFilter: 'blur(24px) saturate(160%)',
          border: `1px solid rgba(240,192,48,0.25)`,
          borderRadius: 18,
          padding: '14px 14px 10px',
          minWidth: 200,
          boxShadow: '0 12px 40px rgba(0,0,0,0.65), 0 0 0 1px rgba(240,192,48,0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: colors.accent, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 4, paddingLeft: 2 }}>
            Admin controls
          </div>

          {isCancelled && (
            <button onClick={() => doAction('reopen')} disabled={loading} style={{ ...actionBtnStyle, background: `${colors.grassLight}18`, color: colors.grassLight, border: `1px solid ${colors.grassLight}33` }}>
              🔄 Reopen game
            </button>
          )}
          {isOpen && (
            <button onClick={() => doAction('close')} disabled={loading} style={{ ...actionBtnStyle, background: `${colors.accent}18`, color: colors.accent, border: `1px solid ${colors.accent}33` }}>
              ✅ Confirm game
            </button>
          )}
          {isConfirmed && !noSplit && (
            <button onClick={() => doAction('shuffle')} disabled={loading} style={actionBtnStyle}>
              🔀 Reshuffle teams
            </button>
          )}
          {!noSplit && (
            <button onClick={() => doAction('randomizeNames')} disabled={loading} style={actionBtnStyle}>
              🎲 New team names
            </button>
          )}

          {/* Pitch fee tracker */}
          {isConfirmed && poll.pitch_fee && (() => {
            const { teamA: ta = [], teamB: tb = [] } = poll.teams || {}
            const inTeams = new Set([...ta, ...tb].filter(p => !p.isGuest).map(p => p.name.toLowerCase()))
            const rawActive = getActivePlayers(poll)
            const feeActive = rawActive.filter(p => inTeams.has(p.name.toLowerCase()))
            const totalHeads = [...ta, ...tb].length
            const perPerson = (poll.pitch_fee / Math.max(1, totalHeads)).toFixed(2)
            const paidCount = feeActive.filter(p => p.paid).length
            return (
              <div style={{ marginTop: 4 }}>
                <div style={{ height: 1, background: 'rgba(255,255,255,0.07)', margin: '4px 0 8px' }} />
                <div style={{ fontSize: 11, fontWeight: 700, color: colors.accent, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>
                  💵 Pitch Fee · ${poll.pitch_fee} total · ${perPerson}/person
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
                  {feeActive.map((p, i) => (
                    <button
                      key={i}
                      onClick={() => doAction('togglePaid', { playerName: p.name })}
                      disabled={loading}
                      style={{
                        background: p.paid ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.05)',
                        border: `1px solid ${p.paid ? 'rgba(34,197,94,0.4)' : 'rgba(255,255,255,0.1)'}`,
                        borderRadius: 20, padding: '3px 10px', fontSize: 13, fontWeight: 600,
                        color: p.paid ? '#22c55e' : colors.muted, cursor: 'pointer',
                      }}
                    >
                      {p.paid ? '✓' : '○'} {p.name.split(' ')[0]}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: colors.muted }}>
                  {paidCount}/{totalHeads} paid · ${(paidCount * parseFloat(perPerson)).toFixed(2)} collected
                </div>
              </div>
            )
          })()}

          <div style={{ height: 1, background: 'rgba(255,255,255,0.07)', margin: '4px 0' }} />

          <Link
            href="/admin"
            onClick={() => setOpen(false)}
            style={{ color: colors.muted, fontSize: 13, fontWeight: 600, padding: '6px 2px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
          >
            All admin controls
            <span style={{ opacity: 0.5 }}>→</span>
          </Link>
        </div>
      )}

      {/* Floating admin FAB */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-label="Admin controls"
        style={{
          position: 'fixed',
          bottom: 100,
          right: 16,
          zIndex: 299,
          width: 46,
          height: 46,
          borderRadius: '50%',
          background: open
            ? colors.accent
            : 'rgba(8, 18, 42, 0.9)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          border: `1.5px solid ${open ? colors.accent : 'rgba(240,192,48,0.4)'}`,
          color: open ? colors.pitch : colors.accent,
          fontSize: open ? 16 : 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          boxShadow: open
            ? `0 4px 20px ${colors.accent}55`
            : '0 4px 20px rgba(0,0,0,0.5)',
          transition: 'all 0.2s ease',
        }}
      >
        {open ? '✕' : '⚙'}
      </button>
    </>
  )
}

// ── Main vote page ────────────────────────────────────────────────────────────
function PollPage({ poll: initialPoll, error }) {
  const router = useRouter()
  const [poll, setPoll] = useState(initialPoll)
  const [name, setName] = useState('')
  const [profile, setProfile] = useState(null)
  const [pin, setPin] = useState('')
  const [players, setPlayers] = useState([])
  const [selectedSlots, setSelectedSlots] = useState([])
  const [expandedSlots, setExpandedSlots] = useState(new Set())
  const [guests, setGuests] = useState(0)
  const [guestPositions, setGuestPositions] = useState([])
  const [note, setNote] = useState('')
  const [guestTerms, setGuestTerms] = useState(() => {
    if (typeof window === 'undefined') return false
    return !!localStorage.getItem('pitchup_terms_accepted')
  })
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [kicking, setKicking] = useState(false)
  const [toast, setToast] = useState('')
  const [hasAccess, setHasAccess] = useState(null)
  const [pollGroups, setPollGroups] = useState([])
  const [showLeaveModal, setShowLeaveModal] = useState(false)
  const [isTentative, setIsTentative] = useState(false)
  const [birthYear, setBirthYear] = useState('')
  const [clubTeam, setClubTeam] = useState(null)

  useEffect(() => {
    const saved = localStorage.getItem('pitchup_player')
    if (saved) {
      const p = JSON.parse(saved)
      setProfile(p)
      setName(p.name)
    } else if (initialPoll?.id) {
      // Restore the name an anonymous (no-profile) player used to vote in this poll
      const anonName = localStorage.getItem(`pitchup_vote_${initialPoll.id}`)
      if (anonName) setName(anonName)
    }
    fetch('/api/players')
      .then(res => res.ok ? res.json() : [])
      .then(setPlayers)
      .catch(() => {})
  }, [])

  // Auto-refresh poll data every 20 s while the poll is open so status
  // changes (confirmation, cancellation, new votes) are visible to all
  // visitors without a manual page reload.
  useEffect(() => {
    if (!initialPoll || poll?.status !== 'open') return
    const id = initialPoll.id
    const interval = setInterval(() => {
      fetch(`/api/poll/${id}`)
        .then(res => res.ok ? res.json() : null)
        .then(data => { if (data) setPoll(data) })
        .catch(() => {})
    }, 20000)
    return () => clearInterval(interval)
  }, [initialPoll, poll?.status])

  useEffect(() => {
    if (!initialPoll || initialPoll.visibility !== 'groups') return
    const url = profile ? `/api/groups?playerId=${profile.id}` : '/api/groups'
    fetch(url)
      .then(res => res.ok ? res.json() : [])
      .then(groups => {
        setPollGroups(groups.filter(g => initialPoll.group_ids.includes(g.id)))
        if (!profile) { setHasAccess(false); return }
        const allowed = groups.some(g => g.status === 'approved' && initialPoll.group_ids.includes(g.id))
        setHasAccess(allowed)
      })
      .catch(() => setHasAccess(false))
  }, [initialPoll, profile])

  // Pre-populate slots when the player already has an entry (allows changing vote).
  // Use a ref so realtime poll updates don't clobber in-progress slot changes.
  const slotsSeededRef = useRef(false)
  useEffect(() => {
    if (slotsSeededRef.current) return
    const entry = (poll?.players || []).find(p =>
      profile ? p.playerId === profile.id : (name.trim() && p.name.toLowerCase() === name.trim().toLowerCase())
    )
    if (entry?.slots?.length) {
      setSelectedSlots(entry.slots)
      slotsSeededRef.current = true
    }
    if (entry?.club_team) {
      setClubTeam(entry.club_team)
    }
  }, [poll?.players, profile?.id, name])

  const matchedPlayer = !profile && players.find(p => p.name.toLowerCase() === name.trim().toLowerCase())
  const ogImageUrl = poll ? `${process.env.NEXT_PUBLIC_APP_URL || ''}/api/og?id=${poll.id}` : undefined
  const [isAdminMode, setIsAdminMode] = useState(false)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('pitchup_admin')
      if (!raw) return
      const { ts } = JSON.parse(raw)
      // Session valid for 12 hours
      if (Date.now() - ts < 12 * 60 * 60 * 1000) setIsAdminMode(true)
    } catch {}
  }, [])

  if (error) {
    return (
      <Layout title="Poll not found">
        <Card>
          <div style={{ textAlign: 'center', padding: 30, color: colors.muted }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Poll not found</div>
            <p style={{ fontSize: 13 }}>This poll may have been deleted or the link is wrong.</p>
          </div>
        </Card>
      </Layout>
    )
  }

  // Computed values used across confirmed, submitted, and open views
  const active = getActivePlayers(poll)
  const waitlist = getWaitlist(poll)
  const totalSpots = getTotalSpots(active)
  const tentatives = getTentativePlayers(poll)
  const venue = findLocation(poll.location)

  // Cutoff countdown — updates every minute
  const cutoffTime = poll.status === 'open' ? getCutoffTime(poll.slots, poll.cutoff_hours) : null
  const [cutoffLabel, setCutoffLabel] = useState(() => {
    if (!cutoffTime) return null
    const mins = Math.round((cutoffTime - Date.now()) / 60000)
    if (mins <= 0) return null
    if (mins < 60) return `Voting closes in ${mins}m`
    const h = Math.floor(mins / 60), m = mins % 60
    return `Voting closes in ${h}h${m > 0 ? ` ${m}m` : ''}`
  })
  useEffect(() => {
    if (!cutoffTime) return
    const tick = () => {
      const mins = Math.round((cutoffTime - Date.now()) / 60000)
      if (mins <= 0) { setCutoffLabel(null); return }
      if (mins < 60) setCutoffLabel(`Voting closes in ${mins}m`)
      else { const h = Math.floor(mins / 60), m = mins % 60; setCutoffLabel(`Voting closes in ${h}h${m > 0 ? ` ${m}m` : ''}`) }
    }
    tick()
    const id = setInterval(tick, 60000)
    return () => clearInterval(id)
  }, [cutoffTime])
  const myEntry = (poll.players || []).find(p => profile
    ? p.playerId === profile.id
    : (name.trim() && p.name.toLowerCase() === name.trim().toLowerCase()))
  const onWaitlist = !!myEntry && waitlist.some(p => p.name.toLowerCase() === myEntry.name.toLowerCase())

  if (poll.status === 'confirmed') {
    return (
      <Layout title={poll.title} description={`Game is on at ${poll.location} — ${formatSlot(poll.game_time)}.`} ogImageUrl={ogImageUrl}>
        <PlayerStatusBanner poll={poll} myEntry={myEntry} onWaitlist={onWaitlist}
          profile={profile} name={name}
          loading={loading} setLoading={setLoading} setToast={setToast} setPoll={setPoll} />
        <GameConfirmed poll={poll} profile={profile} setToast={setToast} />
        <WaitlistCard poll={poll} waitlist={waitlist} myEntry={myEntry} onWaitlist={onWaitlist}
          name={name} setName={setName} profile={profile}
          loading={loading} setLoading={setLoading} setToast={setToast} setPoll={setPoll} />
        <Toast msg={toast} />
        {isAdminMode && <AdminBar poll={poll} onUpdate={setPoll} />}
      </Layout>
    )
  }

  if (poll.status === 'cancelled') {
    return (
      <Layout title={poll.title} description={`Cancelled — not enough players joined (${(poll.players || []).length}/${poll.min_players} minimum).`}>
        <GameCancelled poll={poll} />
        <Toast msg={toast} />
        {isAdminMode && <AdminBar poll={poll} onUpdate={setPoll} />}
      </Layout>
    )
  }

  const toggleSlot = (i) => setSelectedSlots(s => s.includes(i) ? s.filter(x => x !== i) : [...s, i])

  const handleRemoveVote = async (pin) => {
    if (!myEntry) return
    setLoading(true)
    try {
      const res = await fetch(`/api/poll/${poll.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: myEntry.name, pin: pin || undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPoll(data)
      setSubmitted(false)
      setSelectedSlots([])
      setShowLeaveModal(false)
      localStorage.removeItem(`pitchup_vote_${poll.id}`)
      setToast("You've left the game")
    } catch (e) {
      setToast(e.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const handleVote = async () => {
    if (!name.trim()) return
    if (!isTentative && selectedSlots.length === 0) return
    if (matchedPlayer && !/^\d{4,6}$/.test(pin)) {
      setToast(`"${matchedPlayer.name}" already has a profile — enter their PIN to confirm it's you`)
      return
    }
    setLoading(true)
    try {
      let playerId = profile?.id || null
      let positions = profile?.positions || []

      if (matchedPlayer && !profile) {
        const loginRes = await fetch('/api/players/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.trim(), pin }),
        })
        const loginData = await loginRes.json()
        if (!loginRes.ok) throw new Error(loginData.error || 'Incorrect PIN')
        playerId = loginData.id
        positions = loginData.positions
        setProfile(loginData)
        localStorage.setItem('pitchup_player', JSON.stringify(loginData))
      }

      const res = await apiFetch(`/api/poll/${poll.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          slots: isTentative ? [] : selectedSlots,
          tentative: isTentative,
          playerId,
          positions,
          guests: isTentative ? 0 : guests,
          guestPositions: isTentative ? [] : guestPositions.slice(0, guests),
          note: note.trim() || undefined,
          yearOfBirth: birthYear ? parseInt(birthYear, 10) : undefined,
          clubTeam: poll.split_by_club ? clubTeam : undefined,
        }),
      })
      const data = await res.json()
      if (data.code === 'login_required') {
        throw new Error('Enter your PIN to confirm it\'s you, then try again.')
      }
      if (!res.ok) throw new Error(data.error)
      setPoll(data)
      // Persist the voted name for anonymous players so they can find their
      // entry (and leave) when they return to the page without a profile.
      if (!playerId) localStorage.setItem(`pitchup_vote_${poll.id}`, name.trim())
      if (!isTentative) setKicking(true)
      setTimeout(() => setSubmitted(true), 400)
    } catch (e) {
      setToast(e.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  if (submitted) {
    if (poll.status === 'cancelled') return <Layout title={poll.title} ogImageUrl={ogImageUrl}><GameCancelled poll={poll} /></Layout>

    return (
      <Layout title={poll.title}>
        <Card className="vote-success">
          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            {!onWaitlist && totalSpots >= poll.min_players && <GoalCelebration />}
            <div style={{ fontSize: 40, marginBottom: 10 }} className={!myEntry?.tentative && !onWaitlist && totalSpots >= poll.min_players ? 'progress-ball' : ''}>
              {myEntry?.tentative ? '⚡' : onWaitlist ? '⏳' : '✅'}
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>
              {myEntry?.tentative ? "You're marked as tentative" : onWaitlist ? "You're on the waiting list" : totalSpots >= poll.min_players ? "You're in — game is on! ⚽" : "You're in!"}
            </h2>
            <p style={{ color: colors.muted, fontSize: 13 }}>
              {myEntry?.tentative
                ? "You're listed as tentative — no slot needed yet. Come back and tap ⚽ I can make it once you're sure."
                : onWaitlist
                  ? `All ${poll.max_players} spots are taken — you're next in line. You'll get a push notification if a spot opens up.`
                  : totalSpots >= poll.min_players
                    ? `The squad is full! The organiser will confirm the time and lock the teams — you'll get notified.`
                    : `Still filling up. Once ${poll.min_players}+ players join, teams get set and you'll get a notification.`}
            </p>
            <ProgressBar value={totalSpots} max={poll.min_players} />
            <p style={{ color: colors.muted, fontSize: 13, textAlign: 'center', marginBottom: 8 }}>
              {totalSpots} / {poll.min_players}+ confirmed · {poll.max_players} max
              {waitlist.length > 0 ? ` · ${waitlist.length} waiting` : ''}
            </p>
            {!onWaitlist && !myEntry?.tentative && (() => {
              const cutoff = getCutoffTime(poll.slots, poll.cutoff_hours)
              if (!cutoff) return null
              const diffMs = cutoff - new Date()
              if (diffMs <= 0) return null
              const hours = Math.floor(diffMs / 3600000)
              const mins = Math.floor((diffMs % 3600000) / 60000)
              const label = hours > 48 ? `in ${Math.ceil(diffMs / 86400000)} days` : hours > 0 ? `in ${hours}h ${mins}m` : `in ${mins}m`
              return (
                <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 10, padding: '10px 14px', marginBottom: 16, textAlign: 'left' }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#f59e0b', marginBottom: 4 }}>⏰ Voting closes {label}</div>
                  <div style={{ fontSize: 13, color: colors.muted, lineHeight: 1.5 }}>
                    Once voting closes, the organiser confirms the game time and locks the teams. You'll get a push notification.
                  </div>
                </div>
              )
            })()}
            <div style={{ marginBottom: 16 }}></div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center' }}>
              {active.map((p, i) => <PlayerChip key={i} name={p.name} avatar={p.avatar_url} meta={p.note || (p.guests ? `+${p.guests} guest${p.guests > 1 ? 's' : ''}` : p.positions?.length ? p.positions.join(', ') : undefined)} />)}
            </div>
            {waitlist.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
                {waitlist.map((p, i) => <PlayerChip key={i} name={p.name} color={colors.cardYellow} avatar={p.avatar_url} meta={p.guests ? `+${p.guests} guest${p.guests > 1 ? 's' : ''}` : undefined} />)}
              </div>
            )}
            {myEntry && (
              <Btn small variant="ghost" onClick={() => setShowLeaveModal(true)} disabled={loading} style={{ marginTop: 16 }}>
                Leave game
              </Btn>
            )}
          </div>
        </Card>
        {active.length >= poll.min_players && <DraftTeams poll={poll} active={active} />}
        <Toast msg={toast} />
        {showLeaveModal && (
          <LeaveModal
            label="Can't make it?"
            needsPin={!!myEntry?.playerId}
            onConfirm={handleRemoveVote}
            onCancel={() => setShowLeaveModal(false)}
            loading={loading}
          />
        )}
      </Layout>
    )
  }

  return (
    <Layout title={poll.title} description={`${poll.location} · ${totalSpots}/${poll.min_players}+ players — tap to vote on a time`} ogImageUrl={ogImageUrl}>
      <Card style={pollGroups.length > 0 ? { borderLeft: `4px solid ${pollGroups[0].color || colors.grassLight}` } : {}}>
        <Label>{poll.game_type === 'watch_party' ? 'Watch Party — RSVP below' : 'Open game — join below'}</Label>
        {pollGroups.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            {pollGroups.map(g => (
              <Pill key={g.id} color={g.color || colors.muted}>
                {g.logo_url ? <img src={g.logo_url} alt="" style={{ width: 12, height: 12, borderRadius: radius.full, verticalAlign: 'middle', marginRight: 4, objectFit: 'cover' }} /> : '🔒 '}
                {g.name}
              </Pill>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: '-0.5px' }}>{poll.title}</h1>
          {poll.game_type === 'practice' && <span style={{ fontSize: 11, fontWeight: 700, color: '#fb923c', background: 'rgba(251,146,60,0.12)', border: '1px solid rgba(251,146,60,0.25)', borderRadius: 20, padding: '2px 8px', flexShrink: 0 }}>🏃 Practice</span>}
          {poll.game_type === 'competition' && <span style={{ fontSize: 11, fontWeight: 700, color: '#facc15', background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.25)', borderRadius: 20, padding: '2px 8px', flexShrink: 0 }}>🏆 Competition</span>}
          {poll.game_type === 'watch_party' && <span style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa', background: 'rgba(96,165,250,0.12)', border: '1px solid rgba(96,165,250,0.25)', borderRadius: 20, padding: '2px 8px', flexShrink: 0 }}>📺 Watch Party</span>}
          <div style={{ marginLeft: 'auto' }}>
            <SharePollLink poll={poll} inviteText={`Join us for ${poll.title} at ${poll.location} — vote on a time!`} setToast={setToast} />
          </div>
        </div>
        {poll.opponent && (
          <p style={{ fontSize: 13, fontWeight: 700, margin: '0 0 4px', color: poll.game_type === 'competition' ? '#facc15' : '#fb923c' }}>vs {poll.opponent}</p>
        )}
        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 4px' }}>{poll.location} · {poll.game_type === 'watch_party' ? `Max ${poll.max_players} spots` : `Need ${poll.min_players}+ players`}</p>
        <div style={{ margin: '0 0 12px' }}>
          <VenueInfo location={poll.location} />
        </div>
        {poll.notes && (
          <div style={{ background: colors.pitchMid, borderRadius: 8, padding: '8px 12px', marginBottom: 12, fontSize: 13, color: colors.white }}>
            📋 {poll.notes}
          </div>
        )}
        <ProgressBar value={totalSpots} max={poll.min_players} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, margin: '4px 0 16px' }}>
          <p style={{ color: colors.muted, fontSize: 13, margin: 0 }}>
            {totalSpots} / {poll.min_players}+ confirmed · {poll.max_players} max
            {waitlist.length > 0 ? ` · ${waitlist.length} waiting` : ''}
          </p>
          {cutoffLabel && (
            <span style={{
              fontSize: 11, fontWeight: 700, color: cutoffLabel.includes('m') && !cutoffLabel.includes('h') ? '#ef4444' : '#f59e0b',
              background: cutoffLabel.includes('m') && !cutoffLabel.includes('h') ? 'rgba(239,68,68,0.1)' : 'rgba(245,158,11,0.1)',
              border: `1px solid ${cutoffLabel.includes('m') && !cutoffLabel.includes('h') ? 'rgba(239,68,68,0.3)' : 'rgba(245,158,11,0.3)'}`,
              borderRadius: 20, padding: '3px 10px', whiteSpace: 'nowrap',
            }}>
              ⏱ {cutoffLabel}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap' }}>
          {active.map((p, i) => <PlayerChip key={i} name={p.name} avatar={p.avatar_url} meta={p.note || (p.guests ? `+${p.guests} guest${p.guests > 1 ? 's' : ''}` : p.positions?.length ? p.positions.join(', ') : undefined)} />)}
        </div>
        {tentatives.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#f59e0b', margin: '0 0 6px' }}>
              ⚡ Tentative ({tentatives.length})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap' }}>
              {tentatives.map((p, i) => <PlayerChip key={i} name={p.name} color="#f59e0b" avatar={p.avatar_url} />)}
            </div>
          </div>
        )}
        {waitlist.length > 0 && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: colors.muted, margin: '10px 0 6px' }}>
              Waiting list
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap' }}>
              {waitlist.map((p, i) => <PlayerChip key={i} name={p.name} color={colors.cardYellow} />)}
            </div>
          </>
        )}
        {(poll.declines || []).length > 0 && (
          <div style={{ fontSize: 13, color: colors.muted, margin: '8px 0 0' }}>
            😕 {poll.declines.length} can't make it
          </div>
        )}
        {totalSpots >= poll.min_players && (
          <div style={{
            marginTop: 16, padding: '10px 14px', background: `${colors.accent}18`,
            border: `1px solid ${colors.accent}44`, borderRadius: 8,
            display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: colors.accent,
          }}>
            <span className="floating-ball" style={{ fontSize: 18 }}>⚽</span>
            Game is on! {totalSpots} players confirmed — organiser is confirming the time and teams.
          </div>
        )}
      </Card>

      {totalSpots >= poll.min_players && <DraftTeams poll={poll} active={active} />}

      {poll.visibility === 'groups' && hasAccess === false && (
        <Card>
          <Label>Restricted game</Label>
          <p style={{ color: colors.muted, fontSize: 13 }}>
            This game is only open to members of specific groups.{' '}
            <Link href="/profile" style={{ color: colors.accent, textDecoration: 'underline' }}>
              Create or open your profile
            </Link>{' '}
            and request to join the group to be able to vote.
          </p>
        </Card>
      )}

      {myEntry && (
        <Card>
          <Label>You're in ✅</Label>
          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 12px' }}>
            You're registered as <strong style={{ color: colors.white }}>{myEntry.name}</strong>. You can update your available times or leave the game below.
          </p>
          <Btn small variant="ghost" onClick={() => setShowLeaveModal(true)} disabled={loading}>
            Can't make it anymore
          </Btn>
        </Card>
      )}

      <Card>
        <Label>{myEntry ? 'Update your availability' : poll.game_type === 'watch_party' ? 'RSVP for the watch party' : 'Join the game'}</Label>
        {profile ? (
          <>
            <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
              Voting as <strong style={{ color: colors.white }}>{profile.name}</strong> ({profile.positions?.length ? profile.positions.join(', ') : 'Any'}) ·{' '}
              <Link href="/profile" style={{ color: colors.accent, textDecoration: 'underline' }}>Not you?</Link>
            </p>
            {!profile.year_of_birth && (
              <div style={{ marginBottom: 12 }}>
                <p style={{ color: '#f59e0b', fontSize: 13, fontWeight: 600, margin: '0 0 6px' }}>🎂 One-time: what year were you born?</p>
                <Input
                  value={birthYear}
                  onChange={e => setBirthYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="e.g. 1990"
                  inputMode="numeric"
                />
                <p style={{ color: colors.muted, fontSize: 11, margin: '4px 0 0' }}>Helps balance team ages — saved to your profile.</p>
              </div>
            )}
          </>
        ) : (
          <>
            <p style={{ color: colors.white, fontSize: 13, fontWeight: 600, margin: '0 0 6px' }}>👋 First, who are you?</p>
            <Input
              value={name}
              onChange={e => { setName(e.target.value); setPin('') }}
              placeholder="Type your name..."
              list="player-names"
            />
            <datalist id="player-names">
              {players.map(p => <option key={p.id} value={p.name} />)}
            </datalist>
            {matchedPlayer ? (
              <>
                <Input
                  value={pin}
                  onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder={`Enter your PIN to confirm it's you`}
                  type="password"
                />
                <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
                  We recognise "{matchedPlayer.name}" — enter your PIN to join as them.
                </p>
              </>
            ) : (
              <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>
                <Link href="/profile" style={{ color: colors.accent, textDecoration: 'underline' }}>Set up a profile</Link> to save your name and get notified about future games.
              </p>
            )}
          </>
        )}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <button
            onClick={() => setIsTentative(false)}
            style={{
              flex: 1, padding: '10px 0', borderRadius: 10, cursor: 'pointer', fontWeight: 700, fontSize: 15, transition: 'all 0.15s',
              border: `2px solid ${!isTentative ? colors.grassLight : colors.grass + '33'}`,
              background: !isTentative ? colors.grassLight + '18' : 'transparent',
              color: !isTentative ? colors.grassLight : colors.muted,
            }}
          >
            ⚽ I can make it
          </button>
          <button
            onClick={() => setIsTentative(true)}
            style={{
              flex: 1, padding: '10px 0', borderRadius: 10, cursor: 'pointer', fontWeight: 700, fontSize: 15, transition: 'all 0.15s',
              border: `2px solid ${isTentative ? '#f59e0b' : colors.grass + '33'}`,
              background: isTentative ? 'rgba(245,158,11,0.12)' : 'transparent',
              color: isTentative ? '#f59e0b' : colors.muted,
            }}
          >
            ⚡ Tentative
          </button>
        </div>
        {isTentative && (
          <p style={{ color: '#f59e0b', fontSize: 13, margin: '0 0 16px', background: 'rgba(245,158,11,0.08)', borderRadius: 8, padding: '10px 12px' }}>
            You'll be listed as tentative — no time slot needed. Come back to confirm once you're sure.
          </p>
        )}
        {!isTentative && <p style={{ color: colors.white, fontSize: 13, fontWeight: 600, margin: '0 0 6px' }}>Bringing anyone?</p>}
        {!isTentative && <div style={{ display: 'flex', gap: 8, marginBottom: guests > 0 ? 10 : 14 }}>
          {[0, 1, 2].map(n => (
            <button
              key={n}
              onClick={() => {
                setGuests(n)
                setGuestPositions(prev => {
                  const next = [...prev]
                  while (next.length < n) next.push('Any')
                  return next.slice(0, n)
                })
              }}
              style={{
                background: guests === n ? colors.accent + '22' : colors.pitchMid,
                border: `1.5px solid ${guests === n ? colors.accent : colors.grass + '33'}`,
                color: guests === n ? colors.accent : colors.muted,
                borderRadius: 8,
                padding: '6px 14px',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
            >
              {n === 0 ? 'Just me' : `+${n} guest${n > 1 ? 's' : ''}`}
            </button>
          ))}
        </div>}
        {!isTentative && guests > 0 && (
          <div style={{ marginBottom: 14 }}>
            {Array.from({ length: guests }, (_, i) => (
              <div key={i} style={{ marginBottom: 10 }}>
                <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 6px' }}>
                  Guest {guests > 1 ? i + 1 : ''} position <span style={{ fontWeight: 400 }}>(helps balance teams)</span>
                </p>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[['GK', 'Goalkeeper'], ['DEF', 'Defender'], ['MID', 'Midfielder'], ['FWD', 'Forward'], ['Any', 'Any']].map(([label, val]) => {
                    const selected = (guestPositions[i] || 'Any') === val
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setGuestPositions(ps => { const next = [...ps]; next[i] = val; return next })}
                        style={{
                          background: selected ? colors.accent + '22' : colors.pitchMid,
                          border: `1.5px solid ${selected ? colors.accent : colors.grass + '33'}`,
                          color: selected ? colors.accent : colors.muted,
                          borderRadius: 8, padding: '5px 10px',
                          fontSize: 13, fontWeight: 600, cursor: 'pointer',
                        }}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        {poll.split_by_club && !isTentative && (
          <div style={{ marginBottom: 16 }}>
            <p style={{ fontWeight: 700, fontSize: 15, color: colors.white, margin: '0 0 8px' }}>
              ⚽ Which team are you playing for?
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              {[
                { key: 'A', label: poll.team_a_name || 'Team A', color: '#63b3ed' },
                { key: 'B', label: poll.team_b_name || 'Team B', color: '#f687b3' },
              ].map(({ key, label, color }) => (
                <button
                  key={key}
                  onClick={() => setClubTeam(key)}
                  style={{
                    flex: 1,
                    padding: '10px 0',
                    borderRadius: 10,
                    border: `2px solid ${clubTeam === key ? color : color + '44'}`,
                    background: clubTeam === key ? color + '22' : 'transparent',
                    color: clubTeam === key ? color : colors.muted,
                    fontWeight: 700,
                    fontSize: 15,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {!isTentative && <p style={{ color: colors.white, fontSize: 13, fontWeight: 600, margin: '16px 0 2px' }}>📅 Pick your time</p>}
        {!isTentative && <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 10px' }}>👆 Tap a slot to join — select all times that work for you.</p>}
        {!isTentative && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(() => {
            return poll.slots.map((slot, i) => {
              const voters = (poll.players || []).filter(p => (p.slots || []).includes(i))
              const isExpanded = expandedSlots.has(i)
              const shown = isExpanded ? voters : voters.slice(0, 5)
              const extra = voters.length - 5
              const selected = selectedSlots.includes(i)
              return (
                <button
                  key={i}
                  onClick={() => toggleSlot(i)}
                  style={{
                    background: selected ? colors.grassLight + '18' : colors.pitchMid,
                    border: `2px solid ${selected ? colors.grassLight : colors.grass + '33'}`,
                    color: colors.white,
                    borderRadius: 10,
                    padding: '10px 14px',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                    textAlign: 'left',
                    width: '100%',
                    position: 'relative',
                  }}
                >
                  <div style={{ paddingRight: 32 }}>
                    <span style={{ color: selected ? colors.grassLight : colors.white, fontWeight: 700 }}>
                      {formatSlot(slot)}
                    </span>
                    {voters.length > 0 && (
                      <span style={{ display: 'block', fontSize: 11, color: colors.muted, marginTop: 1 }}>
                        {voters.length} player{voters.length !== 1 ? 's' : ''} available
                      </span>
                    )}
                    <WeatherBadge lat={venue?.lat} lon={venue?.lon} datetime={slot} />
                    {voters.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8, alignItems: 'center' }}>
                        {shown.map((p, j) => (
                          <span key={j} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: colors.grass + '15', border: `1px solid ${colors.grass}33`, borderRadius: 20, padding: '2px 8px 2px 3px', fontSize: 11, color: colors.white, fontWeight: 500 }}>
                            <Avatar name={p.name} src={p.avatar_url} size={16} />
                            {p.name.split(' ')[0]}
                          </span>
                        ))}
                        {!isExpanded && extra > 0 && (
                          <span
                            role="button"
                            onClick={e => { e.stopPropagation(); setExpandedSlots(prev => new Set([...prev, i])) }}
                            style={{ fontSize: 11, color: colors.accent, cursor: 'pointer', fontWeight: 600, padding: '2px 6px', borderRadius: 20, border: `1px solid ${colors.accent}44` }}
                          >
                            +{extra} more
                          </span>
                        )}
                        {isExpanded && voters.length > 5 && (
                          <span
                            role="button"
                            onClick={e => { e.stopPropagation(); setExpandedSlots(prev => { const s = new Set(prev); s.delete(i); return s }) }}
                            style={{ fontSize: 11, color: colors.muted, cursor: 'pointer', padding: '2px 6px' }}
                          >
                            ▲ less
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {/* Checkmark circle top-right */}
                  <div style={{
                    position: 'absolute', top: 10, right: 10,
                    width: 24, height: 24, borderRadius: 12,
                    background: selected ? colors.grassLight : 'transparent',
                    border: `2px solid ${selected ? colors.grassLight : colors.muted + '55'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 13, color: '#0a1628', fontWeight: 800,
                    flexShrink: 0, transition: 'all 0.15s',
                  }}>
                    {selected ? '✓' : ''}
                  </div>
                </button>
              )
            })
          })()}
        </div>}
        <Input
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder="Note for the group (optional, e.g. 'running 5 min late')"
          style={{ marginTop: 12 }}
        />
        {!profile && (
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 14, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={guestTerms}
              onChange={e => {
                setGuestTerms(e.target.checked)
                if (e.target.checked) localStorage.setItem('pitchup_terms_accepted', '1')
                else localStorage.removeItem('pitchup_terms_accepted')
              }}
              style={{ marginTop: 2, flexShrink: 0 }}
            />
            <span style={{ fontSize: 13, color: colors.muted, lineHeight: 1.5 }}>
              I confirm I am 18+, fit to play contact sport, and understand that participation is at my own risk. PitchUp accepts no liability for injury or loss.{' '}
              <a href="/terms" style={{ color: colors.muted, textDecoration: 'underline' }}>Full terms</a>
            </span>
          </label>
        )}
        <div style={{ marginTop: 16 }}>
          <button
            onClick={handleVote}
            disabled={!name.trim() || (!isTentative && selectedSlots.length === 0) || loading || kicking || (matchedPlayer && !/^\d{4,6}$/.test(pin)) || (poll.visibility === 'groups' && hasAccess === false) || (!profile && !guestTerms) || (profile && !profile.year_of_birth && birthYear.length !== 4) || (poll.split_by_club && !clubTeam && !isTentative)}
            style={{
              width: '100%',
              background: (isTentative || selectedSlots.length > 0) && name.trim()
                ? isTentative ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' : `linear-gradient(135deg, ${colors.grassLight} 0%, ${colors.grass} 100%)`
                : colors.pitchMid,
              color: (isTentative || selectedSlots.length > 0) && name.trim() ? '#0a1628' : colors.muted,
              border: `2px solid ${(isTentative || selectedSlots.length > 0) && name.trim() ? (isTentative ? '#f59e0b' : colors.grassLight) : colors.grass + '22'}`,
              borderRadius: 14,
              padding: '17px 20px',
              fontSize: 18,
              fontWeight: 800,
              cursor: (isTentative || selectedSlots.length > 0) ? 'pointer' : 'default',
              transition: 'all 0.2s',
              boxShadow: (isTentative || selectedSlots.length > 0) && name.trim() ? `0 4px 20px ${isTentative ? '#f59e0b' : colors.grassLight}33` : 'none',
            }}
          >
            {kicking ? <>Joining <span className="kick-ball">{poll.game_type === 'watch_party' ? '📺' : '⚽'}</span></> : loading ? 'Saving...' : isTentative ? '⚡ Mark me as tentative' : poll.game_type === 'watch_party' ? "I'm in — count me 📺" : "I'm in — count me ⚽"}
          </button>
        </div>
        {name.trim() && !myEntry && (() => {
          const declines = poll.declines || []
          const hasDeclined = declines.some(d => d.toLowerCase() === name.trim().toLowerCase())
          const handleDecline = async () => {
            setLoading(true)
            try {
              const res = await apiFetch(`/api/poll/${poll.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: name.trim(), remove: hasDeclined }),
              })
              const data = await res.json()
              if (!res.ok) throw new Error(data.error)
              setPoll(data)
              setToast(hasDeclined ? 'Removed — you can still join!' : "Got it — we'll miss you 👋")
              setTimeout(() => setToast(''), 2500)
            } catch (e) {
              setToast(e.message || 'Something went wrong')
            } finally {
              setLoading(false)
            }
          }
          return (
            <div style={{ textAlign: 'center', marginTop: 12 }}>
              <button
                onClick={handleDecline}
                disabled={loading}
                style={{ background: 'none', border: 'none', color: hasDeclined ? colors.danger : colors.muted, fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}
              >
                {hasDeclined ? '✓ You said you can\'t make it — undo?' : "Can't make it this time"}
              </button>
              {declines.length > 0 && (
                <div style={{ fontSize: 11, color: colors.muted, marginTop: 4 }}>
                  {declines.length} player{declines.length !== 1 ? 's' : ''} can't make it
                </div>
              )}
            </div>
          )
        })()}
      </Card>

      <Comments poll={poll} profileName={profile?.name || name || null} />

      <Toast msg={toast} />
      {isAdminMode && <AdminBar poll={poll} onUpdate={setPoll} />}
      {showLeaveModal && (
        <LeaveModal
          label="Can't make it?"
          needsPin={!!myEntry?.playerId}
          onConfirm={handleRemoveVote}
          onCancel={() => setShowLeaveModal(false)}
          loading={loading}
        />
      )}
    </Layout>
  )
}

// Server-side fetch poll data
// What a visitor sees when a game is private and they're not in its group.
// An admin (password saved in this browser) can still open it.
function PrivateGame({ pollId }) {
  const [adminPoll, setAdminPoll] = useState(null)

  useEffect(() => {
    let password = null
    try {
      const saved = JSON.parse(localStorage.getItem('pitchup_admin') || 'null')
      if (saved?.password && Date.now() - saved.ts < 12 * 60 * 60 * 1000) password = saved.password
    } catch {}
    if (!password) return
    fetch(`/api/poll/${pollId}`, { headers: { authorization: `Bearer ${password}` } })
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data) setAdminPoll(data) })
      .catch(() => {})
  }, [pollId])

  if (adminPoll) return <PollPage poll={adminPoll} />

  const signInAgain = () => {
    try { localStorage.removeItem('pitchup_player') } catch {}
    window.location.href = `/profile?next=${encodeURIComponent(`/poll/${pollId}`)}`
  }

  return (
    <Layout title="Private game">
      <Card>
        <div style={{ textAlign: 'center', padding: 30 }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>🔒</div>
          <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 8 }}>This game is private</div>
          <p style={{ fontSize: 13, color: colors.muted, lineHeight: 1.5, margin: '0 0 18px' }}>
            It's only open to members of the group it was set up for. If that's you, sign in with your profile
            to see it — even if you were signed in before, you'll need to do it once more.
          </p>
          <Btn onClick={signInAgain}>Sign in</Btn>
          <div style={{ marginTop: 12 }}>
            <Link href="/" style={{ fontSize: 13, color: colors.muted }}>Back to home</Link>
          </div>
        </div>
      </Card>
    </Layout>
  )
}

export default function PollRoute(props) {
  if (props.privateGame) return <PrivateGame pollId={props.pollId} />
  return <PollPage {...props} />
}

export async function getServerSideProps({ params, req }) {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    // Pass the visitor's cookies on so the API can tell whether they're in a private game's group
    const res = await fetch(`${baseUrl}/api/poll/${params.id}`, { headers: { cookie: req.headers.cookie || '' } })
    if (res.status === 403) return { props: { poll: null, privateGame: true, pollId: params.id } }
    if (!res.ok) throw new Error('Not found')
    const poll = await res.json()
    return { props: { poll } }
  } catch {
    return { props: { poll: null, error: 'Not found' } }
  }
}
