const LOCALE = 'es-CL'
const DATE_ONLY = /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?(?:Z|\+00(?::?00)?))?$/

/**
 * Convierte un valor de Supabase en Date, en la zona horaria del usuario.
 *
 * Postgres distingue `date` (un día del calendario) de `timestamptz` (un instante).
 * `new Date('2026-12-31')` lo interpreta como medianoche UTC, que en Chile todavía es
 * el 30: por eso los cierres se veían un día antes. Un día del calendario se arma como
 * medianoche LOCAL. `tasks.due_date` es timestamptz pero se elige en un <input type="date">,
 * así que la medianoche UTC exacta también es "un día".
 */
export function parseDate(value) {
  if (!value) return null
  const dateOnly = String(value).match(DATE_ONLY)
  const date = new Date(dateOnly ? `${dateOnly[1]}T00:00:00` : value)
  if (Number.isNaN(date.getTime()) || date.getFullYear() < 1900) return null
  return date
}

export function formatDate(value, { fallback = '—', dateStyle = 'medium' } = {}) {
  const date = parseDate(value)
  return date ? new Intl.DateTimeFormat(LOCALE, { dateStyle }).format(date) : fallback
}

export function formatDateTime(value, { fallback = '—', dateStyle = 'medium' } = {}) {
  const date = parseDate(value)
  return date ? new Intl.DateTimeFormat(LOCALE, { dateStyle, timeStyle: 'short' }).format(date) : fallback
}

/** Fecha local como AAAA-MM-DD, el formato de <input type="date">. */
export function toDateInput(value) {
  const date = value instanceof Date ? value : parseDate(value)
  if (!date) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** true si el día ya pasó. Lo que vence hoy todavía está a tiempo. */
export function isPastDue(value, now = new Date()) {
  const date = parseDate(value)
  if (!date) return false
  return date < new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

export function formatCurrency(value) {
  if (value === null || value === undefined || value === '') return '—'
  return '$' + new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(value)
}

export function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1).replaceAll('_', ' ') : ''
}
