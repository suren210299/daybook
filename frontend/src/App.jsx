import { useCallback, useEffect, useState } from 'react'
import { api, auth, connect } from './api.js'
import SignIn, { NewPassword } from './SignIn.jsx'
import Expenses from './Expenses.jsx'
import Settings from './Settings.jsx'
import People from './People.jsx'

// Supabase reports an expired email link in the address; read it before it is cleared.
const linkError = new URLSearchParams(location.hash.slice(1)).get('error_description')

export default function App() {
  const [session, setSession] = useState()
  const [recovering, setRecovering] = useState(false)
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    let sub
    connect().then((client) => {
      sub = client.auth.onAuthStateChange((event, next) => {
        if (event === 'PASSWORD_RECOVERY') setRecovering(true)
        setSession(next)
      }).data.subscription
    }).catch(() => setBroken(true))
    return () => sub?.unsubscribe()
  }, [])

  if (broken) {
    return (
      <Notice title="Daybook can't be reached">
        <p>Check your connection, then try again.</p>
        <button className="primary" onClick={() => location.reload()}>Try again</button>
      </Notice>
    )
  }
  if (session === undefined) return <p className="loading">Opening Daybook…</p>
  if (!session) return <SignIn linkError={linkError} />
  if (recovering) return <NewPassword onDone={() => setRecovering(false)} />
  // The key clears everything on screen when a different person signs in.
  return <Account key={session.user.id} />
}

export function Notice({ title, children }) {
  return (
    <main className="notice">
      <p className="brand">Daybook</p>
      <h1>{title}</h1>
      {children}
    </main>
  )
}

function Account() {
  const [me, setMe] = useState()
  const [error, setError] = useState('')
  const [page, setPage] = useState('expenses')
  const [waiting, setWaiting] = useState(0)

  const load = useCallback(async () => {
    setError('')
    try {
      const next = await api.me()
      setMe(next)
      if (next.role === 'admin' && next.status === 'approved') {
        setWaiting((await api.users()).filter((u) => u.status === 'pending').length)
      }
    } catch (e) { setError(e.message) }
  }, [])
  useEffect(() => { load() }, [load])

  const signOut = <button className="quiet" onClick={() => auth().signOut({ scope: 'local' })}>Sign out</button>

  if (!me) {
    return error
      ? <Notice title="Your account didn't load"><p>{error}</p><button className="primary" onClick={load}>Try again</button>{signOut}</Notice>
      : <p className="loading">Opening Daybook…</p>
  }
  if (me.status === 'pending') {
    return (
      <Notice title="Waiting for approval">
        <p>An admin needs to approve <b>{me.email}</b> before you can start. Check back once they have.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" onClick={load}>Check again</button>{signOut}
      </Notice>
    )
  }
  if (me.status === 'blocked') {
    return (
      <Notice title="No access">
        <p>An admin has turned off access for <b>{me.email}</b>. Ask them if you think this is a mistake.</p>
        {signOut}
      </Notice>
    )
  }

  const pages = [['expenses', 'Expenses'], ['settings', 'Settings']]
  if (me.role === 'admin') pages.push(['people', 'People'])

  return (
    <>
      <header>
        <p className="brand">Daybook</p>
        <nav>
          {pages.map(([id, label]) => (
            <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>
              {label}
              {id === 'people' && waiting > 0 && <span className="count" aria-label={`${waiting} waiting`}>{waiting}</span>}
            </button>
          ))}
        </nav>
        {signOut}
      </header>
      {page === 'expenses' && <Expenses settings={me.settings} />}
      {page === 'settings' && <Settings me={me} onSaved={setMe} />}
      {page === 'people' && <People me={me} onWaiting={setWaiting} />}
    </>
  )
}
