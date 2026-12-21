import { formatSlot, getActivePlayers, expandWithGuests, generateTeams } from '../../../lib/teams'
import { colors } from '../../../lib/tokens'
import { supabaseAdmin, isSupabaseConfigured } from '../../../lib/supabase'
import { canViewPoll } from '../../../lib/pollAccess'

function AvatarShare({ name, src }) {
  const initials = (name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()
  const hue = [...(name || '')].reduce((h, c) => h + c.charCodeAt(0), 0) % 360
  if (src) return <img src={src} alt={name} style={{ width: 24, height: 24, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  return (
    <span style={{ width: 24, height: 24, borderRadius: '50%', flexShrink: 0, background: `hsl(${hue},40%,35%)`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#fff' }}>
      {initials}
    </span>
  )
}

const POS_ORDER = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward']
const POS_ABBR = { Goalkeeper: 'GK', Defender: 'DEF', Midfielder: 'MID', Forward: 'FWD' }

function groupByPosition(players) {
  const groups = {}
  players.forEach(p => {
    const pos = p.positions?.[0]
    const key = POS_ORDER.includes(pos) ? pos : 'Any'
    ;(groups[key] = groups[key] || []).push(p)
  })
  const result = []
  POS_ORDER.forEach(pos => { if (groups[pos]?.length) result.push({ label: POS_ABBR[pos], players: groups[pos] }) })
  if (groups['Any']?.length) result.push({ label: '⚽', players: groups['Any'] })
  return result
}

export default function SharePage({ poll, error }) {
  if (error || !poll || poll.status !== 'confirmed') {
    return (
      <div style={{ minHeight: '100vh', background: colors.pitch, display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.muted, fontFamily: 'system-ui, sans-serif' }}>
        Not available
      </div>
    )
  }

  const noSplit = poll.no_team_split || false
  const { teamA = [], teamB = [] } = poll.teams || {}
  const nameA = poll.team_a_name || 'Team A'
  const nameB = poll.team_b_name || 'Team B'
  // For no-split games, collect all players in a single squad list
  const squad = noSplit
    ? [...teamA, ...teamB].filter(p => !p.isGuest)
    : []

  const playerRow = (p, i, list, borderColor) => (
    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, color: colors.white, padding: '5px 0', borderBottom: i < list.length - 1 ? `1px solid ${borderColor}` : 'none' }}>
      <AvatarShare name={p.name} src={p.avatar_url} />
      {p.name}
    </div>
  )

  const posGroupedBlock = (players, borderColor) => {
    const grouped = groupByPosition(players)
    return grouped.map(({ label, players: grp }) => (
      <div key={label} style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', color: borderColor, opacity: 0.7, textTransform: 'uppercase', marginBottom: 4 }}>{label}</div>
        {grp.map((p, i) => playerRow(p, i, grp, borderColor))}
      </div>
    ))
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: `linear-gradient(135deg, ${colors.pitch} 0%, ${colors.pitchMid} 100%)`,
      fontFamily: 'system-ui, -apple-system, sans-serif',
      padding: 24,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
    }}>
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: 28, paddingTop: 16 }}>
        <div style={{ fontSize: 32, marginBottom: 8 }}>⚽</div>
        <h1 style={{ fontSize: 22, fontWeight: 900, color: colors.white, margin: '0 0 4px', letterSpacing: '-0.5px' }}>{poll.title}</h1>
        {poll.opponent && (
          <p style={{ fontSize: 15, fontWeight: 700, color: colors.accent, margin: '2px 0 4px' }}>vs {poll.opponent}</p>
        )}
        <p style={{ color: colors.muted, fontSize: 13, margin: 0 }}>📅 {formatSlot(poll.game_time)} · 📍 {poll.location}</p>
        {poll.score_a != null && (
          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <span style={{ fontSize: 32, fontWeight: 900, color: poll.score_a > poll.score_b ? colors.teamA : colors.white }}>{poll.score_a}</span>
            <span style={{ color: colors.muted, fontWeight: 700, fontSize: 18 }}>—</span>
            <span style={{ fontSize: 32, fontWeight: 900, color: poll.score_b > poll.score_a ? colors.teamB : colors.white }}>{poll.score_b}</span>
          </div>
        )}
      </div>

      {noSplit ? (
        /* Single squad list for practice / competition vs external opponent */
        <div style={{ width: '100%', maxWidth: 480, background: `${colors.grassLight}18`, border: `2px solid ${colors.grassLight}44`, borderRadius: 16, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 900, color: colors.grassLight, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
            ⚽ Squad ({squad.length})
          </div>
          {posGroupedBlock(squad, colors.grassLight)}
        </div>
      ) : (
        /* Two-team split for internal pickup games */
        <div style={{ display: 'flex', gap: 16, width: '100%', maxWidth: 480 }}>
          <div style={{ flex: 1, background: `${colors.teamA}18`, border: `2px solid ${colors.teamA}44`, borderRadius: 16, padding: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 900, color: colors.teamA, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              ⚪ {nameA}
            </div>
            {posGroupedBlock(teamA.filter(p => !p.isGuest), colors.teamA)}
          </div>
          <div style={{ flex: 1, background: `${colors.teamB}18`, border: `2px solid ${colors.teamB}44`, borderRadius: 16, padding: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 900, color: colors.teamB, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              🎨 {nameB}
            </div>
            {posGroupedBlock(teamB.filter(p => !p.isGuest), colors.teamB)}
          </div>
        </div>
      )}

      <div style={{ marginTop: 28, fontSize: 13, color: colors.muted, textAlign: 'center' }}>
        pitchup.app · screenshot &amp; share ⚽
      </div>
    </div>
  )
}

export async function getServerSideProps({ params, req }) {
  if (!isSupabaseConfigured()) return { props: { error: true } }
  try {
    const db = supabaseAdmin()
    const { data: poll, error } = await db.from('polls').select('*').eq('id', params.id).single()
    if (error || !poll || poll.status !== 'confirmed') return { props: { error: true } }
    if (!(await canViewPoll(db, poll, req))) return { props: { error: true } }

    // Rebuild teams from current active players so the share page always
    // reflects who's actually in the game, not a potentially stale snapshot.
    const active = getActivePlayers(poll)
    const teams = poll.teams && poll.teams.teamA?.length > 0
      ? poll.teams  // use stored teams (preserves any manual edits)
      : generateTeams(expandWithGuests(active))

    // Cross-reference stored teams against current active list so players who
    // dropped out after confirmation don't appear on the share card.
    const activeNames = new Set(active.map(p => p.name.toLowerCase()))
    const filterStale = list => list.filter(p => p.isGuest || activeNames.has(p.name.toLowerCase()))

    return {
      props: {
        poll: {
          ...poll,
          teams: {
            teamA: filterStale(teams.teamA || []),
            teamB: filterStale(teams.teamB || []),
          },
        },
      },
    }
  } catch {
    return { props: { error: true } }
  }
}
