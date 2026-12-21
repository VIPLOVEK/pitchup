// POST /api/players/logout — drop the signed-in session cookie
import { clearSessionCookie } from '../../../lib/session'

export default function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  clearSessionCookie(res)
  return res.status(200).json({ ok: true })
}
