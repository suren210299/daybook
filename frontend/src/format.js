const pad = (n) => String(n).padStart(2, '0')

// Dates are kept as plain YYYY-MM-DD in the person's own time zone.
export const toDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => toDay(new Date())
export const parseDay = (day) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const shiftMonth = (month, by) => {
  const [y, m] = month.split('-').map(Number)
  return toDay(new Date(y, m - 1 + by, 1)).slice(0, 7)
}
export const dayTitle = (day) =>
  parseDay(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
export const monthTitle = (month) =>
  parseDay(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

export const money = (value, currency) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(value))

// Short form for calendar squares: 42, 1.2K
export const brief = (value) => {
  const n = Number(value)
  if (n < 1) return '<1'
  return new Intl.NumberFormat(undefined, n < 1000
    ? { maximumFractionDigits: 0 }
    : { notation: 'compact', maximumFractionDigits: 1 }).format(n)
}
