import { createClient } from '@supabase/supabase-js'

let supabase

// The API hands the browser its two public Supabase values, so there is one .env file.
export async function connect() {
  const res = await fetch('/api/config')
  if (!res.ok) throw new Error('config')
  const { url, key } = await res.json()
  supabase = createClient(url, key)
  return supabase
}

export const auth = () => supabase.auth

async function send(method, path, body) {
  const { data } = await supabase.auth.getSession()
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${data.session?.access_token ?? ''}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body && JSON.stringify(body),
    })
  } catch {
    throw new Error("Can't reach Daybook. Check your connection and try again.")
  }
  if (res.ok) return res
  if (res.status === 401) await supabase.auth.signOut({ scope: 'local' })
  const detail = (await res.json().catch(() => ({}))).detail
  const error = new Error(
    typeof detail === 'string' ? detail
      : res.status === 422 ? "One of those values isn't valid. Check them and try again."
      : 'Something went wrong. Try again in a moment.',
  )
  error.status = res.status
  throw error
}

const json = (...args) => send(...args).then((r) => (r.status === 204 ? null : r.json()))

export const api = {
  me: () => json('GET', '/me'),
  saveSettings: (s) => json('PUT', '/settings', s),
  month: (m) => json('GET', `/expenses?month=${m}`),
  add: (e) => json('POST', '/expenses', e),
  edit: (id, e) => json('PUT', `/expenses/${id}`, e),
  remove: (id) => json('DELETE', `/expenses/${id}`),
  users: () => json('GET', '/admin/users'),
  history: () => json('GET', '/admin/history'),
  setAccess: (id, access) => json('PUT', `/admin/users/${id}`, access),
  async download(month) {
    const blob = await (await send('GET', `/expenses.csv${month ? `?month=${month}` : ''}`)).blob()
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `expenses-${month ?? 'all'}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  },
}
