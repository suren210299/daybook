import { useState } from 'react'
import { api } from './api.js'

const names = new Intl.DisplayNames(undefined, { type: 'currency' })
const currencies = (Intl.supportedValuesOf?.('currency') ?? ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY'])
  .map((code) => [code, names.of(code)]).sort((a, b) => a[1].localeCompare(b[1]))

export default function Settings({ me, onSaved }) {
  const [form, setForm] = useState({
    full_name: me.full_name,
    currency: me.settings.currency,
    monthly_budget: me.settings.monthly_budget ?? '',
    categories: me.settings.categories,
  })
  const [fresh, setFresh] = useState('')
  const [message, setMessage] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (patch) => { setMessage({}); setForm({ ...form, ...patch }) }

  function addCategory() {
    const name = fresh.trim()
    if (!name) return
    if (form.categories.some((c) => c.toLowerCase() === name.toLowerCase())) return setMessage({ error: `${name} is already in the list.` })
    if (form.categories.length >= 30) return setMessage({ error: 'You can have up to 30 categories.' })
    set({ categories: [...form.categories, name] }); setFresh('')
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setMessage({})
    try {
      const budget = String(form.monthly_budget).trim()
      onSaved(await api.saveSettings({ ...form, monthly_budget: budget === '' ? null : budget }))
      setMessage({ ok: 'Settings saved.' })
    } catch (err) { setMessage({ error: err.message }) } finally { setBusy(false) }
  }

  return (
    <main className="page">
      <h1>Settings</h1>
      <p>Only you can see these. You're signed in as {me.email}.</p>
      <form className="stack" onSubmit={submit}>
        <label>Your name<input maxLength={80} value={form.full_name} onChange={(e) => set({ full_name: e.target.value })} /></label>
        <label>Currency
          <select value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
            {currencies.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
          </select>
          <small>Changes the symbol only. Amounts you've already entered aren't converted.</small>
        </label>
        <label>Monthly budget (optional)
          <input type="number" inputMode="decimal" min="0.01" max="9999999999" step="0.01" value={form.monthly_budget}
            onChange={(e) => set({ monthly_budget: e.target.value })} />
        </label>
        <fieldset>
          <legend>Categories</legend>
          <ul className="taglist">
            {form.categories.map((c) => (
              <li key={c}>{c}
                <button type="button" disabled={form.categories.length === 1} aria-label={`Remove ${c}`}
                  onClick={() => set({ categories: form.categories.filter((x) => x !== c) })}>×</button>
              </li>
            ))}
          </ul>
          <div className="row">
            <input aria-label="New category" placeholder="New category" maxLength={40} value={fresh} onChange={(e) => setFresh(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCategory() } }} />
            <button type="button" className="quiet" onClick={addCategory}>Add category</button>
          </div>
          <small>Removing a category keeps the expenses already filed under it.</small>
        </fieldset>
        {message.error && <p className="error" role="alert">{message.error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Save settings</button>
          <span role="status">{message.ok}</span></div>
      </form>
      <h2>Your data</h2>
      <button className="quiet" onClick={() => api.download().catch((e) => setMessage({ error: e.message }))}>Download all my expenses</button>
    </main>
  )
}
