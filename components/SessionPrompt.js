import { useState, useEffect, useRef } from 'react'
import { Btn, Input } from './UI'
import { colors } from '../lib/tokens'
import { registerSessionPrompt } from '../lib/clientAuth'

const STORAGE_KEY = 'pitchup_player'

// The "enter your PIN to confirm it's you" prompt behind apiFetch. Mounted
// once in Layout; shows only when the server asks for a sign-in.
export default function SessionPrompt() {
  const [request, setRequest] = useState(null) // { name }
  const [pin, setPin] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(null) // shared by requests that arrive while it's open

  useEffect(() => registerSessionPrompt((name) => {
    if (pending.current) return pending.current.promise
    let resolve
    const promise = new Promise(r => { resolve = r })
    pending.current = { promise, resolve }
    // The server names the profile when it knows it; otherwise use the one this device remembers
    let known = name
    if (!known) { try { known = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')?.name } catch {} }
    setPin(''); setNameInput(''); setError(''); setRequest({ name: known || null })
    return promise
  }), [])

  const finish = (ok) => {
    pending.current?.resolve(ok)
    pending.current = null
    setRequest(null)
  }

  const submit = async () => {
    if (!request.name && !nameInput.trim()) { setError('Enter your name'); return }
    if (!/^\d{4,6}$/.test(pin)) { setError('Enter your 4–6 digit PIN'); return }
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/players/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: request.name || nameInput.trim(), pin }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Incorrect PIN')
      // Keep this device's saved profile in step if it's the same person
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
        if (saved?.id === data.id) localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, ...data }))
      } catch {}
      finish(true)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (!request) return null
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ background: '#0d1f38', borderRadius: '20px 20px 0 0', padding: '24px 20px 32px', width: '100%', maxWidth: 480 }}>
        <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 8 }}>Confirm it's you</div>
        <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 12px', lineHeight: 1.5 }}>
          {request.name ? `${request.name} has a profile, so enter its PIN to continue.` : 'Sign in with your profile to continue.'} You'll only be asked once on this device.
        </p>
        {!request.name && (
          <Input placeholder="Your name" value={nameInput} onChange={e => { setNameInput(e.target.value); setError('') }} autoFocus />
        )}
        <Input
          type="password"
          inputMode="numeric"
          placeholder="PIN (4–6 digits)"
          value={pin}
          onChange={e => { setPin(e.target.value.replace(/\D/g, '')); setError('') }}
          onKeyDown={e => e.key === 'Enter' && submit()}
          autoFocus={!!request.name}
        />
        {error && <p style={{ color: colors.danger, fontSize: 13, margin: '-6px 0 10px' }}>{error}</p>}
        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <Btn variant="ghost" style={{ flex: 1 }} onClick={() => finish(false)} disabled={busy}>Cancel</Btn>
          <Btn style={{ flex: 1 }} onClick={submit} disabled={busy || pin.length < 4 || (!request.name && !nameInput.trim())}>{busy ? 'Checking…' : 'Continue'}</Btn>
        </div>
      </div>
    </div>
  )
}
