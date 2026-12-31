import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { brief, dayTitle, money, monthTitle, parseDay, shiftMonth, toDay, today } from './format.js'

export default function Expenses({ settings }) {
  const [day, setDay] = useState(today)
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const panel = useRef(null)
  const wanted = useRef(month)
  const cash = (v) => money(v, settings.currency)

  const load = useCallback(async () => {
    wanted.current = month
    try {
      const next = await api.month(month)
      // Ignore a slow answer for a month the person has already left.
      if (wanted.current === month) { setData({ month, ...next }); setError('') }
    } catch (e) { if (wanted.current === month) setError(e.message) }
  }, [month])
  useEffect(() => { load() }, [load])

  function pick(next) {
    setDay(next); setMonth(next.slice(0, 7)); setEditing(null)
    if (matchMedia('(max-width: 820px)').matches) panel.current?.scrollIntoView()
  }
  function turn(by) {
    const next = shiftMonth(month, by)
    const now = today()
    setMonth(next); setEditing(null)
    setDay(now.startsWith(next) ? now : `${next}-01`)
  }

  const ready = data?.month === month
  const summary = ready ? data.summary : null
  const entries = ready ? data.expenses.filter((e) => e.spent_on === day) : []

  return (
    <main className="book">
      <section className="day" ref={panel}>
        <h1>{day === today() ? <>Today <small>{dayTitle(day)}</small></> : dayTitle(day)}</h1>
        <ExpenseForm key={editing?.id ?? `new-${day}`} day={day} editing={editing} settings={settings}
          onCancel={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null)
            setDay(saved.spent_on)
            if (saved.spent_on.startsWith(month)) load()
            else setMonth(saved.spent_on.slice(0, 7))
          }} />
        {error && <p className="error" role="alert">{error} <button className="link" onClick={load}>Reload</button></p>}
        {ready && (entries.length === 0
          ? <p className="empty">Nothing written down for this day yet.</p>
          : <>
            <ul className="entries">
              {entries.map((e) => (
                <Entry key={e.id} entry={e} cash={cash} onEdit={() => { setEditing(e); panel.current?.scrollIntoView() }}
                  onRemoved={() => { if (editing?.id === e.id) setEditing(null); load() }} />
              ))}
            </ul>
            {entries.length > 1 && <p className="daytotal"><span>Day total</span><b>{cash(summary.by_day[day])}</b></p>}
          </>)}
      </section>

      <section className="month">
        <div className="monthbar">
          <button className="turn" onClick={() => turn(-1)} aria-label="Previous month">‹</button>
          <h2>{monthTitle(month)}</h2>
          <button className="turn" onClick={() => turn(1)} aria-label="Next month">›</button>
          {month !== today().slice(0, 7) && <button className="link" onClick={() => pick(today())}>Go to today</button>}
        </div>
        <Calendar month={month} day={day} totals={summary?.by_day ?? {}} cash={cash} onPick={pick} />
        {summary && <Totals summary={summary} cash={cash} month={month} onError={setError} />}
      </section>
    </main>
  )
}

function ExpenseForm({ day, editing, settings, onSaved, onCancel }) {
  const [form, setForm] = useState(editing
    ? { ...editing, amount: String(editing.amount) }
    : { amount: '', category: '', note: '', spent_on: day })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const amount = useRef(null)
  const set = (patch) => { setError(''); setForm((f) => ({ ...f, ...patch })) }
  // Keep an old category selectable even after it is removed in settings.
  const categories = editing && !settings.categories.includes(editing.category)
    ? [...settings.categories, editing.category] : settings.categories
  const symbol = new Intl.NumberFormat(undefined, { style: 'currency', currency: settings.currency })
    .formatToParts(0).find((p) => p.type === 'currency').value

  async function submit(e) {
    e.preventDefault()
    // Accept 1,250.50 as well as 12,50
    let value = form.amount.replace(/\s/g, '')
    value = /^\d+,\d{1,2}$/.test(value) ? value.replace(',', '.') : value.replace(/,(?=\d{3})/g, '')
    if (!/^(\d{1,10}(\.\d{0,2})?|\.\d{1,2})$/.test(value) || Number(value) <= 0) {
      setError('Enter an amount above zero, such as 12.50.')
      return amount.current.focus()
    }
    if (!form.category) return setError('Choose a category.')
    setBusy(true)
    const body = { amount: Number(value).toFixed(2), category: form.category, note: form.note.trim(), spent_on: form.spent_on }
    try {
      const saved = await (editing ? api.edit(editing.id, body) : api.add(body))
      if (!editing) { setForm({ amount: '', category: '', note: '', spent_on: saved.spent_on }); amount.current.focus() }
      onSaved(saved)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <form className="entry-form" onSubmit={submit} noValidate>
      <label className="amount">Amount
        <span><i aria-hidden="true">{symbol}</i>
          <input ref={amount} inputMode="decimal" autoComplete="off" placeholder="0.00" maxLength={16}
            value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
        </span>
      </label>
      <fieldset>
        <legend>Category</legend>
        <div className="chips">
          {categories.map((c) => (
            <label key={c}><input type="radio" name="category" checked={form.category === c} onChange={() => set({ category: c })} /><span>{c}</span></label>
          ))}
        </div>
      </fieldset>
      <div className="pair">
        <label>Note (optional)<input maxLength={200} value={form.note} onChange={(e) => set({ note: e.target.value })} /></label>
        <label>Date<input type="date" required min="2000-01-01" max="2099-12-31" value={form.spent_on} onChange={(e) => set({ spent_on: e.target.value })} /></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="primary" disabled={busy || !form.spent_on}>{editing ? 'Save changes' : 'Add expense'}</button>
        {editing && <button type="button" className="quiet" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  )
}

function Entry({ entry, cash, onEdit, onRemoved }) {
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  async function remove() {
    try { await api.remove(entry.id); onRemoved() } catch (e) { setError(e.message) }
  }
  const what = `${entry.category}, ${cash(entry.amount)}`
  return (
    <li>
      <div><b>{entry.category}</b>{entry.note && <span>{entry.note}</span>}</div>
      <strong>{cash(entry.amount)}</strong>
      <p className="tools">
        {asking ? <>
          <span>Delete this expense?</span>
          <button className="link danger" onClick={remove}>Delete</button>
          <button className="link" onClick={() => setAsking(false)}>Keep</button>
        </> : <>
          <button className="link" onClick={onEdit} aria-label={`Edit ${what}`}>Edit</button>
          <button className="link" onClick={() => setAsking(true)} aria-label={`Delete ${what}`}>Delete</button>
        </>}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
    </li>
  )
}

function Calendar({ month, day, totals, cash, onPick }) {
  const first = parseDay(`${month}-01`)
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const days = Array.from({ length }, (_, i) => toDay(new Date(first.getFullYear(), first.getMonth(), i + 1)))
  const now = today()
  const names = Array.from({ length: 7 }, (_, i) =>
    new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' })) // 1 Jan 2023 was a Sunday
  return (
    <div className="calendar">
      {names.map((n) => <span key={n} className="weekday" aria-hidden="true">{n}</span>)}
      {days.map((d, i) => {
        const spent = totals[d]
        const kind = spent ? 'spent' : d > now ? 'ahead' : 'blank'
        return (
          <button key={d} className={`cell ${kind}`} style={i ? undefined : { gridColumnStart: first.getDay() + 1 }}
            aria-pressed={d === day} aria-current={d === now ? 'date' : undefined}
            aria-label={`${dayTitle(d)}, ${spent ? cash(spent) : 'nothing written down'}`} onClick={() => onPick(d)}>
            <span>{i + 1}</span>{spent && <b>{brief(spent)}</b>}
          </button>
        )
      })}
    </div>
  )
}

function Totals({ summary, cash, month, onError }) {
  const { total, left, budget, by_category: rows } = summary
  const top = Number(rows[0]?.total ?? 0)
  return (
    <div className="totals">
      <p className="sum"><span>Spent this month</span><b>{cash(total)}</b></p>
      {budget != null && (
        <p className={`sum ${left < 0 ? 'over' : ''}`}>
          <span>{left < 0 ? 'Over budget by' : `Left of ${cash(budget)}`}</span><b>{cash(Math.abs(left))}</b>
        </p>
      )}
      {rows.length > 0 && <>
        <ul className="bars">
          {rows.map((r) => (
            <li key={r.category}><span>{r.category}</span><i style={{ '--w': `${(Number(r.total) / top) * 100}%` }} /><b>{cash(r.total)}</b></li>
          ))}
        </ul>
        <button className="link" onClick={() => api.download(month).catch((e) => onError(e.message))}>Download this month as a spreadsheet</button>
      </>}
    </div>
  )
}
