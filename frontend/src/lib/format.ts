import type { Hours, OrderStatus, Restaurant } from './types'

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function formatClock(t: string | null): string {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  const suffix = h >= 12 ? 'pm' : 'am'
  const hour = h % 12 === 0 ? 12 : h % 12
  return m ? `${hour}:${String(m).padStart(2, '0')}${suffix}` : `${hour}${suffix}`
}

export function formatHours(h: Hours): string {
  if (h.is_closed || !h.opens_at || !h.closes_at) return 'Closed'
  return `${formatClock(h.opens_at)}–${formatClock(h.closes_at)}`
}

/** Collapse consecutive days with identical hours: "Tue–Thu 5pm–10pm". */
export function groupHours(hours: Hours[]): { days: string; hours: string }[] {
  const sorted = [...hours].sort((a, b) => a.weekday - b.weekday)
  const groups: { start: number; end: number; label: string }[] = []
  for (const h of sorted) {
    const label = formatHours(h)
    const last = groups.at(-1)
    if (last && last.label === label && last.end === h.weekday - 1) last.end = h.weekday
    else groups.push({ start: h.weekday, end: h.weekday, label })
  }
  return groups.map((g) => ({
    days: g.start === g.end ? WEEKDAYS[g.start] : `${WEEKDAYS[g.start].slice(0, 3)}–${WEEKDAYS[g.end].slice(0, 3)}`,
    hours: g.label,
  }))
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: 'Received',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

export function formatTime(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(iso))
}

export function formatDateTime(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

export function minutesSince(iso: string, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000))
}

export const DIETARY_LABEL: Record<string, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  'gluten-free': 'Gluten-free',
  spicy: 'Spicy',
  'contains-nuts': 'Contains nuts',
  'dairy-free': 'Dairy-free',
}

/** Weekday (0 = Monday) and "HH:MM" at the restaurant, regardless of the visitor's time zone. */
export function restaurantNow(timeZone: string, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday)
  return { weekday, hhmm: `${parts.hour}:${parts.minute}` }
}

export function openingLine(r: Pick<Restaurant, 'hours' | 'is_open_now' | 'timezone'>, now = new Date()): string {
  const { weekday, hhmm } = restaurantNow(r.timezone, now)
  const today = r.hours.find((h) => h.weekday === weekday)
  if (r.is_open_now) return today?.closes_at ? `Open now, until ${formatClock(today.closes_at)}` : 'Open now'
  if (today && !today.is_closed && today.opens_at && hhmm < today.opens_at.slice(0, 5))
    return `Opens today at ${formatClock(today.opens_at)}`
  for (let i = 1; i <= 7; i++) {
    const next = r.hours.find((h) => h.weekday === (weekday + i) % 7)
    if (next && !next.is_closed && next.opens_at) {
      const day = i === 1 ? 'tomorrow' : WEEKDAYS[next.weekday]
      return `Dining room opens ${day} at ${formatClock(next.opens_at)}`
    }
  }
  return 'Closed now'
}
