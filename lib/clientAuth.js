// Browser-side helper for actions the server only accepts from a signed-in
// player (voting, declining, chat, MVP, ...). If the server answers "log in
// first" — which happens once for anyone whose phone remembers their profile
// but has no login cookie yet — apiFetch asks for their PIN in a small
// prompt, signs them in, and repeats the request, so they don't have to hunt
// for a sign-in page or redo what they were doing.

let askForSession = null

export function registerSessionPrompt(fn) {
  askForSession = fn
  return () => { if (askForSession === fn) askForSession = null }
}

export async function apiFetch(url, options) {
  const res = await fetch(url, options)
  if (res.status !== 401 || !askForSession) return res
  const data = await res.clone().json().catch(() => null)
  if (data?.code !== 'login_required') return res
  const signedIn = await askForSession(data.name)
  return signedIn ? fetch(url, options) : res
}
