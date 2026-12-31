import { useEffect, useState } from 'react'
import { api } from './api.js'

const GROUPS = [
  ['pending', 'Waiting for approval'],
  ['approved', 'Approved'],
  ['blocked', 'No access'],
]

// One plain sentence per entry, such as "asha@example.com approved maya@example.com"
function describe(h) {
  const did = []
  if (h.old_status !== h.new_status) {
    did.push(h.new_status === 'approved' ? 'approved'
      : h.new_status === 'pending' ? 'moved back to waiting'
      : h.old_status === 'pending' ? 'declined' : 'turned off access for')
  }
  if (h.new_role === 'admin' && h.old_role !== 'admin') did.push('gave the admin role to')
  if (h.old_role === 'admin' && h.new_role !== 'admin') did.push('removed the admin role from')
  return `${h.changed_by_email ?? 'Someone working directly in the database'} ${did.join(' and ')} ${h.user_email}`
}

function History({ version }) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (open) api.history().then((r) => { setRows(r); setError('') }).catch((e) => setError(e.message))
  }, [open, version])
  return (
    <section>
      <h2>History of access changes</h2>
      <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide history' : 'Show history'}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {open && rows && (rows.length === 0 ? <p className="empty">No changes yet.</p> : (
        <ul className="history">
          {rows.map((h) => (
            <li key={h.id}><time dateTime={h.changed_at}>{new Date(h.changed_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
              <span>{describe(h)}</span></li>
          ))}
        </ul>
      ))}
    </section>
  )
}

export default function People({ me, onWaiting }) {
  const [users, setUsers] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const show = (list) => { setUsers(list); onWaiting(list.filter((u) => u.status === 'pending').length) }
  useEffect(() => { api.users().then(show).catch((e) => setError(e.message)) }, [])

  async function change(user, status, role = 'user') {
    setBusy(user.id); setError('')
    try {
      const next = await api.setAccess(user.id, { status, role })
      show(users.map((u) => (u.id === next.id ? next : u)))
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  return (
    <main className="page">
      <h1>People</h1>
      <p>Decide who can use Daybook. You can't see anyone else's expenses or settings.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {users && GROUPS.map(([status, title]) => {
        const list = users.filter((u) => u.status === status)
        if (!list.length && status !== 'pending') return null
        return (
          <section key={status}>
            <h2>{title}</h2>
            {!list.length && <p className="empty">Nobody is waiting.</p>}
            <ul className="people">
              {list.map((u) => (
                <li key={u.id}>
                  <div><b>{u.full_name || u.email}</b>
                    <span>{u.full_name && u.email}{u.role === 'admin' && ' (admin)'}</span>
                    <span>Joined {new Date(u.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span></div>
                  {u.id === me.id ? <span>This is you</span> : (
                    <div className="row">
                      {status !== 'approved' && <button className="primary" disabled={!!busy} onClick={() => change(u, 'approved')}>Approve</button>}
                      {status === 'approved' && (u.role === 'admin'
                        ? <button className="quiet" disabled={!!busy} onClick={() => change(u, 'approved', 'user')}>Remove as admin</button>
                        : <button className="quiet" disabled={!!busy} onClick={() => change(u, 'approved', 'admin')}>Make admin</button>)}
                      {status !== 'blocked' && <button className="quiet danger" disabled={!!busy} onClick={() => change(u, 'blocked')}>{status === 'pending' ? 'Decline' : 'Turn off access'}</button>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {users && <History version={users} />}
    </main>
  )
}
