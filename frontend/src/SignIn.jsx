import { useState } from 'react'
import { auth } from './api.js'
import { Notice } from './App.jsx'

const COPY = {
  in: { title: 'Sign in', button: 'Sign in' },
  up: { title: 'Create your account', button: 'Create account' },
  reset: { title: 'Reset your password', button: 'Email me a link' },
}

export default function SignIn({ linkError }) {
  const [mode, setMode] = useState('in')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState(linkError ? 'That email link has expired or was already used. Request a new one.' : '')
  const [sent, setSent] = useState('')
  const [busy, setBusy] = useState(false)
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) })
  const go = (next) => { setMode(next); setError(''); setSent('') }

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    const email = form.email.trim()
    const redirect = location.origin
    let result
    if (mode === 'in') result = await auth().signInWithPassword({ email, password: form.password })
    if (mode === 'up') {
      result = await auth().signUp({
        email, password: form.password,
        options: { data: { full_name: form.name.trim() }, emailRedirectTo: redirect },
      })
    }
    if (mode === 'reset') result = await auth().resetPasswordForEmail(email, { redirectTo: redirect })
    setBusy(false)
    if (result.error) return setError(explain(result.error))
    if (mode === 'up' && !result.data.session) setSent('confirm')
    if (mode === 'reset') setSent('reset')
  }

  if (sent) {
    return (
      <Notice title="Check your email">
        <p>{sent === 'confirm'
          ? <>Open the link we sent to <b>{form.email}</b> to confirm your address. After that, an admin approves your account.</>
          : <>If <b>{form.email}</b> has an account, a link to set a new password is on its way.</>}</p>
        <button className="primary" onClick={() => go('in')}>Back to sign in</button>
      </Notice>
    )
  }

  return (
    <main className="notice">
      <p className="brand">Daybook</p>
      <h1>{COPY[mode].title}</h1>
      {mode === 'in' && <p>Write down what you spend, the day you spend it. Only you can see your expenses.</p>}
      {mode === 'up' && <p>An admin approves each new account before it can be used.</p>}
      <form onSubmit={submit} className="stack">
        {mode === 'up' && <label>Your name<input required maxLength={80} autoComplete="name" {...field('name')} /></label>}
        <label>Email<input type="email" required autoComplete="email" {...field('email')} /></label>
        {mode !== 'reset' && (
          <label>Password
            <input type="password" required minLength={mode === 'up' ? 8 : undefined}
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'} {...field('password')} />
            {mode === 'up' && <small>At least 8 characters</small>}
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{COPY[mode].button}</button>
      </form>
      <p className="links">
        {mode === 'in' ? <>
          <button className="link" onClick={() => go('up')}>Create an account</button>
          <button className="link" onClick={() => go('reset')}>Forgot your password?</button>
        </> : <button className="link" onClick={() => go('in')}>Back to sign in</button>}
      </p>
    </main>
  )
}

export function NewPassword({ onDone }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    const { error } = await auth().updateUser({ password })
    if (error) setError(explain(error))
    else onDone()
  }
  return (
    <Notice title="Choose a new password">
      <form onSubmit={submit} className="stack">
        <label>New password
          <input type="password" required minLength={8} autoComplete="new-password"
            value={password} onChange={(e) => setPassword(e.target.value)} />
          <small>At least 8 characters</small>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary">Save password</button>
      </form>
    </Notice>
  )
}

function explain(error) {
  switch (error.code) {
    case 'invalid_credentials': return "That email and password don't match. Try again or reset your password."
    case 'email_not_confirmed': return 'Confirm your email first. Open the link we sent when you signed up.'
    case 'user_already_exists': return 'That email already has an account. Sign in instead.'
    case 'over_email_send_rate_limit': return 'Too many emails sent. Wait an hour, then try again.'
    default: return error.message || 'Something went wrong. Try again in a moment.'
  }
}
