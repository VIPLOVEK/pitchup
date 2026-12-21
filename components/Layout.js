import SessionPrompt from './SessionPrompt'
import { useState, useEffect } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { colors } from '../lib/tokens'
import OnboardingSlideshow, { ONBOARDING_KEY } from './Onboarding'

// ── SVG nav icons ─────────────────────────────────────────────────────────────
function HomeIcon({ active }) {
  const c = active ? colors.accent : colors.muted
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12l9-9 9 9" />
      <path d="M5 10v9a1 1 0 001 1h4v-5h4v5h4a1 1 0 001-1v-9" />
    </svg>
  )
}

function TrophyIcon({ active }) {
  const c = active ? colors.accent : colors.muted
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 3h12v8c0 3.314-2.686 6-6 6s-6-2.686-6-6V3z" />
      <path d="M6 5H4a2 2 0 00-2 2v1c0 1.657 1.343 3 3 3h1" />
      <path d="M18 5h2a2 2 0 012 2v1c0 1.657-1.343 3-3 3h-1" />
      <line x1="12" y1="17" x2="12" y2="21" />
      <line x1="8" y1="21" x2="16" y2="21" />
    </svg>
  )
}

function PersonIcon({ active }) {
  const c = active ? colors.accent : colors.muted
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 3.582-7 8-7s8 3 8 7" />
    </svg>
  )
}

function GlobeIcon({ active }) {
  const c = active ? colors.accent : colors.muted
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <line x1="2" y1="12" x2="22" y2="12"/>
      <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
    </svg>
  )
}

const NAV_ITEMS = [
  { href: '/', label: 'Home',      Icon: HomeIcon   },
  { href: '/leaderboard', label: 'Rankings', Icon: TrophyIcon },
  { href: '/profile', label: 'Me',       Icon: PersonIcon },
]

const checkStyle = {
  display: 'flex', alignItems: 'flex-start', gap: 10,
  marginBottom: 12, cursor: 'pointer',
}
const checkLabelStyle = { fontSize: 13, color: '#a0aec0', lineHeight: 1.6 }

function DisclaimerModal() {
  const [player, setPlayer] = useState(null)
  const [age, setAge] = useState(false)
  const [fitness, setFitness] = useState(false)
  const [risk, setRisk] = useState(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem('pitchup_player')
      if (!saved) return
      const p = JSON.parse(saved)
      if (!p.terms_accepted_at) setPlayer(p)
    } catch (_) {}
  }, [])

  if (!player) return null

  const allChecked = age && fitness && risk

  const accept = async () => {
    if (!allChecked) return
    try {
      const res = await fetch(`/api/players/${player.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acceptTerms: true }),
      })
      const data = await res.json()
      if (res.ok) {
        localStorage.setItem('pitchup_player', JSON.stringify({ ...player, terms_accepted_at: data.terms_accepted_at }))
      }
    } catch (_) {}
    setPlayer(null)
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.88)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 20,
    }}>
      <div style={{
        background: '#0a1628',
        border: `1px solid ${colors.grass}33`,
        borderRadius: 16,
        padding: 28,
        maxWidth: 400,
        width: '100%',
        maxHeight: '90vh',
        overflowY: 'auto',
      }}>
        <div style={{ fontSize: 32, textAlign: 'center', marginBottom: 12 }}>⚽</div>
        <h2 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 8px', textAlign: 'center', color: colors.white }}>
          Before you play
        </h2>
        <p style={{ color: '#a0aec0', fontSize: 13, lineHeight: 1.6, margin: '0 0 20px', textAlign: 'center' }}>
          Please confirm the following before joining games.
        </p>

        <label style={checkStyle}>
          <input type="checkbox" checked={age} onChange={e => setAge(e.target.checked)} style={{ marginTop: 2, flexShrink: 0 }} />
          <span style={checkLabelStyle}>I am <strong style={{ color: colors.white }}>18 years of age or older</strong></span>
        </label>

        <label style={checkStyle}>
          <input type="checkbox" checked={fitness} onChange={e => setFitness(e.target.checked)} style={{ marginTop: 2, flexShrink: 0 }} />
          <span style={checkLabelStyle}>I confirm I am <strong style={{ color: colors.white }}>fit to play contact sport</strong> and have no medical condition that would make it unsafe for me to participate</span>
        </label>

        <label style={{ ...checkStyle, marginBottom: 20 }}>
          <input type="checkbox" checked={risk} onChange={e => setRisk(e.target.checked)} style={{ marginTop: 2, flexShrink: 0 }} />
          <span style={checkLabelStyle}>I understand football is a contact sport with risk of injury and I participate <strong style={{ color: colors.white }}>voluntarily at my own risk</strong>. PitchUp and its organisers accept no liability for any injury or loss.</span>
        </label>

        <button
          onClick={accept}
          disabled={!allChecked}
          style={{
            width: '100%',
            background: allChecked ? `linear-gradient(135deg, ${colors.accent} 0%, #d4960a 100%)` : '#1a2a40',
            color: allChecked ? '#0a1628' : '#4a5568',
            border: 'none',
            borderRadius: 10,
            padding: '14px 20px',
            fontSize: 16,
            fontWeight: 700,
            cursor: allChecked ? 'pointer' : 'default',
            transition: 'all 0.2s',
          }}
        >
          I agree — let's play
        </button>

        <p style={{ textAlign: 'center', margin: '12px 0 0' }}>
          <a href="/terms" style={{ color: '#4a5568', fontSize: 13 }}>View full terms & conditions</a>
        </p>
      </div>
    </div>
  )
}

export default function Layout({ children, title = 'PitchUp', description = 'PitchUp — organise your football games', ogImageUrl }) {
  const router = useRouter()
  const isAdmin = router.pathname.startsWith('/admin')
  const [showOnboarding, setShowOnboarding] = useState(false)

  useEffect(() => {
    try {
      if (!localStorage.getItem(ONBOARDING_KEY)) setShowOnboarding(true)
    } catch (_) {}
  }, [])
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || ''
  const ogImage = ogImageUrl || (appUrl ? `${appUrl}/logo.png` : '/logo.png')

  function isActive(href) {
    if (href === '/') return router.pathname === '/'
    return router.pathname.startsWith(href)
  }

  return (
    <>
      <DisclaimerModal />
      <SessionPrompt />
      <OnboardingSlideshow open={showOnboarding} onClose={() => setShowOnboarding(false)} />
      <Head>
        <title>{title}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content={description} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
        <link rel="icon" href="/logo.png" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="theme-color" content={colors.pitch} />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="PitchUp" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:image" content={ogImage} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content={ogImage} />
      </Head>

      {/* Frosted glass header */}
      <header style={{
        background: 'rgba(6, 13, 24, 0.88)',
        backdropFilter: 'blur(20px) saturate(160%)',
        WebkitBackdropFilter: 'blur(20px) saturate(160%)',
        borderBottom: '1px solid rgba(240, 192, 48, 0.18)',
        boxShadow: '0 1px 0 rgba(240,192,48,0.06), 0 4px 24px rgba(0,0,0,0.5)',
        padding: '0 20px',
        height: 56,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18, letterSpacing: '-0.5px' }}>
          <img
            className="brand-logo"
            src="/logo.png"
            alt="PitchUp"
            style={{
              height: 34, width: 34, borderRadius: '50%',
              boxShadow: `0 0 0 2px ${colors.accent}44, 0 0 14px ${colors.accent}22`,
            }}
          />
          <span>Pitch<span style={{ color: colors.accent }}>Up</span></span>
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => setShowOnboarding(true)}
            title="How to use PitchUp"
            style={{
              background: 'rgba(255,255,255,0.07)',
              border: '1px solid rgba(255,255,255,0.12)',
              color: colors.muted,
              borderRadius: '50%',
              width: 32, height: 32,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 15, fontWeight: 800, cursor: 'pointer',
              lineHeight: 1,
            }}
          >?</button>
        <Link
          href={isAdmin ? '/' : '/admin'}
          style={{
            background: isAdmin ? 'transparent' : `linear-gradient(135deg, ${colors.accent} 0%, #d4960a 100%)`,
            color: isAdmin ? colors.muted : colors.pitch,
            border: isAdmin ? '1px solid rgba(255,255,255,0.1)' : 'none',
            borderRadius: 8,
            padding: '6px 16px',
            fontWeight: 700,
            fontSize: 13,
            boxShadow: isAdmin ? 'none' : `0 2px 12px ${colors.accent}40`,
            letterSpacing: '0.01em',
          }}
        >
          {isAdmin ? '← Back' : 'Admin'}
        </Link>
        </div>
      </header>

      <main style={{ maxWidth: 480, margin: '0 auto', padding: '24px 16px 118px' }}>
        {children}
        <div style={{ textAlign: 'center', marginTop: 12, display: 'flex', justifyContent: 'center', gap: 16 }}>
          <Link href="/feedback" style={{ color: colors.muted, fontSize: 13, fontWeight: 600, letterSpacing: '0.02em' }}>
            💡 Suggest a feature
          </Link>
          <Link href="/terms" style={{ color: colors.muted, fontSize: 13, fontWeight: 600, letterSpacing: '0.02em' }}>
            Terms
          </Link>
        </div>
      </main>

      {/* Floating island bottom navigation */}
      <nav style={{
        position: 'fixed',
        bottom: 16,
        left: 14,
        right: 14,
        zIndex: 100,
        background: 'rgba(8, 16, 36, 0.94)',
        backdropFilter: 'blur(28px) saturate(180%)',
        WebkitBackdropFilter: 'blur(28px) saturate(180%)',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 28,
        display: 'flex',
        padding: '4px 6px',
        boxShadow: '0 8px 40px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.04), inset 0 1px 0 rgba(255,255,255,0.06)',
      }}>
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active = isActive(href)
          return (
            <Link
              key={href}
              href={href}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '10px 0',
                textDecoration: 'none',
                gap: 4,
                position: 'relative',
                borderRadius: 22,
              }}
            >
              {active && (
                <div style={{
                  position: 'absolute',
                  inset: '4px 8px',
                  background: `linear-gradient(145deg, rgba(240,192,48,0.18) 0%, rgba(240,192,48,0.08) 100%)`,
                  border: '1px solid rgba(240,192,48,0.22)',
                  borderRadius: 18,
                }} />
              )}
              <span style={{ position: 'relative', zIndex: 1, lineHeight: 1 }}>
                <Icon active={active} />
              </span>
              <span style={{
                position: 'relative',
                zIndex: 1,
                fontSize: 11,
                fontWeight: active ? 700 : 500,
                color: active ? colors.accent : colors.muted,
                letterSpacing: '0.03em',
              }}>
                {label}
              </span>
            </Link>
          )
        })}
      </nav>
    </>
  )
}
