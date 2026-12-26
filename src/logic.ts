import type { Acc, Cat, Data, Debt, Fixed, Op, Tx, TxType } from './types'
import { LISTS } from './types'
import { T } from './i18n'
import { CURRENCIES, currency } from './money'

export type Period = 'day' | 'mon' | 'yr'
export const ACCS: Acc[] = ['cash', 'bank', 'wallet']
export const INCOME = ['salary', 'extra', 'gift', 'other']
export const DEFAULT_CATS = ['food', 'transport', 'shop', 'bills', 'home_c', 'health', 'fun', 'other'] as const

export const newId = () => crypto.randomUUID()
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

// Dates are local yyyy-mm-dd strings, so they compare and group as text.
const p2 = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const toDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => iso(new Date())
export const plus = (s: string, n: number) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d) }
export const daysBetween = (a: string, b: string) => Math.round((+toDate(b) - +toDate(a)) / 864e5)
export const daysInMonth = (s: string) => { const d = toDate(s); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() }
const LEN = { day: 10, mon: 7, yr: 4 }
export const samePeriod = (p: Period, a: string, b: string) => a.slice(0, LEN[p]) === b.slice(0, LEN[p])
export const periodStart = (p: Period, s: string) => (p === 'day' ? s : p === 'mon' ? s.slice(0, 8) + '01' : s.slice(0, 5) + '01-01')
export const shift = (p: Period, s: string, n: number) => {
  if (p === 'day') return plus(s, n)
  const d = toDate(periodStart(p, s))
  if (p === 'mon') d.setMonth(d.getMonth() + n)
  else d.setFullYear(d.getFullYear() + n)
  return iso(d)
}

/** Reads "1,250.5" or "١٢٥٠٫٥" and returns piastres, or NaN. */
export const parseMoney = (v: string) => {
  const s = v.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace(/٫/g, '.').replace(/[,٬\s]/g, '')
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Math.round(+s * 100) : NaN
}
export const formatMoney = (n: number) =>
  (Math.abs(n) / 100).toLocaleString('en-US', n % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })

/** How much a transaction changes one place, or the total when no place is given. */
export const effect = (x: Tx, a?: Acc) => {
  if (x.nb) return 0
  if (x.type === 'move') return a ? (x.to === a ? x.amt : 0) - (x.acc === a ? x.amt : 0) : 0
  if (a && x.acc !== a) return 0
  return x.type === 'in' ? x.amt : -x.amt
}
export const balance = (d: Data, a?: Acc) =>
  (d.meta ? (a ? d.meta.init[a] : sum(ACCS.map(k => d.meta!.init[k]))) : 0) + sum(d.tx.map(x => effect(x, a)))

export const inPeriod = (l: Tx[], p: Period, at: string) => l.filter(x => samePeriod(p, x.date, at))
/** Spending or income. Debts are excluded: a loan is not income. */
export const total = (l: Tx[], k: TxType) => sum(l.filter(x => x.type === k && x.cat !== 'debt').map(x => x.amt))
/** Money that really came in or went out, debts included. */
export const flow = (l: Tx[], k: TxType) => sum(l.filter(x => x.type === k && !x.nb).map(x => x.amt))
export const spending = (l: Tx[]) => l.filter(x => x.type === 'out' && x.cat !== 'debt')
export const byCat = (l: Tx[]) => {
  const o: Record<string, number> = {}
  for (const x of spending(l)) o[x.cat] = (o[x.cat] ?? 0) + x.amt
  return o
}
/** This period, and the same number of days of the one before (null when there are no records from then). */
export const compare = (d: Data, p: Period, at: string, now: string) => {
  const isNow = samePeriod(p, at, now)
  const start = periodStart(p, at), end = isNow ? now : plus(shift(p, at, 1), -1)
  const prevStart = periodStart(p, shift(p, at, -1))
  const cut = plus(prevStart, daysBetween(start, end))
  const first = d.tx.reduce((a, x) => (x.date < a ? x.date : a), now)
  const prevAll = inPeriod(d.tx, p, prevStart)
  return { cur: inPeriod(d.tx, p, at), prev: first <= prevStart ? prevAll.filter(x => !isNow || x.date <= cut) : null, prevAll, isNow }
}

/** Categories by spending, each with its share and its change from the period before. */
export const ranking = (d: Data, p: Period, at: string, now: string) => {
  const c = compare(d, p, at, now)
  const a = byCat(c.cur), b = c.prev ? byCat(c.prev) : null
  const all = total(c.cur, 'out')
  return [...new Set([...Object.keys(a), ...Object.keys(b ?? {})])]
    .map(cat => ({ cat, v: a[cat] ?? 0, before: b ? b[cat] ?? 0 : null, share: all ? (a[cat] ?? 0) / all : 0 }))
    .sort((x, y) => y.v - x.v || (y.before ?? 0) - (x.before ?? 0))
}

export type Reason = { k: 'incUp' | 'incDown' | 'catUp' | 'catDown' | 'share'; cat?: string; v: number; share?: number }
/** What counts as a small expense, in the person's currency. */
export const smallOf = (d: Data) => CURRENCIES[currency(d.meta?.cur)].small * 100
const noise = (d: Data) => smallOf(d) / 5 // smaller changes are not worth explaining
/** Why this period ends short (net < 0) or with savings (net > 0). */
export const explain = (d: Data, p: Period, at: string, now: string) => {
  const c = compare(d, p, at, now), SMALL = noise(d)
  const inc = total(c.cur, 'in'), out = total(c.cur, 'out'), net = inc - out
  const rank = ranking(d, p, at, now)
  const reasons: Reason[] = []
  if (c.prev) {
    const was = total(c.prev, 'in')
    if (net < 0 && was - inc >= SMALL) reasons.push({ k: 'incDown', v: was - inc })
    if (net > 0 && inc - was >= SMALL) reasons.push({ k: 'incUp', v: inc - was })
    for (const r of rank) {
      const more = r.v - r.before!
      if (net < 0 && more >= SMALL) reasons.push({ k: 'catUp', cat: r.cat, v: more })
      if (net > 0 && -more >= SMALL) reasons.push({ k: 'catDown', cat: r.cat, v: -more })
    }
    reasons.sort((a, b) => b.v - a.v).splice(3)
  }
  // With nothing to compare, the biggest expenses are the explanation.
  if (net < 0) for (const r of rank) if (reasons.length < 3 && r.v > 0 && !reasons.some(x => x.cat === r.cat)) reasons.push({ k: 'share', cat: r.cat, v: r.v, share: r.share })
  // Income that came later in the month last time has probably not arrived yet.
  const usual = total(c.prevAll, 'in')
  const later = c.isNow && c.prev && net < 0 ? Math.max(0, Math.min(usual - total(c.prev, 'in'), usual - inc)) : 0
  const debts = sum(c.cur.filter(x => x.cat === 'debt' && x.type === 'out' && x.role === 'pay').map(x => x.amt))
  return { inc, out, net, reasons, later, debts }
}

export type Tip = { k: 'missing' | 'over' | 'back' | 'small' | 'late' | 'nobudget'; cat?: string; v: number }
/** Practical steps from this month's records, biggest first. No AI involved. */
export const tips = (d: Data, now: string): Tip[] => {
  const SMALL = noise(d), tiny = smallOf(d)
  const cur = inPeriod(d.tx, 'mon', now), by = byCat(cur), out: Tip[] = []
  if (by.missing) out.push({ k: 'missing', v: by.missing })
  const fixed = new Set(d.fixed.map(f => f.cat))
  for (const r of ranking(d, 'mon', now, now)) {
    const c = d.cats.find(x => x.id === r.cat)
    if (!c) continue
    if (c.budget && r.v - c.budget >= SMALL) out.push({ k: 'over', cat: r.cat, v: r.v - c.budget })
    else if (r.before != null && !fixed.has(r.cat) && r.v - r.before >= SMALL) out.push({ k: 'back', cat: r.cat, v: r.v - r.before })
  }
  const small = sum(spending(cur).filter(x => x.amt < tiny).map(x => x.amt))
  if (small >= tiny * 3) out.push({ k: 'small', v: Math.round(small / 3 / 100) * 100 })
  const late = sum(d.debts.filter(b => b.dir === 'owe' && b.due && b.due < now).map(b => debtLeft(d, b)))
  if (late) out.push({ k: 'late', v: late })
  out.sort((a, b) => b.v - a.v)
  if (cur.length && !d.cats.some(c => c.budget && !c.off)) out.push({ k: 'nobudget', v: 0 })
  return out.slice(0, 5)
}

/** The only figures the AI receives: totals. No people, notes, places or single transactions. */
export const aiSummary = (d: Data, now: string, name: (id: string) => string) => {
  const egp = (n: number) => Math.round(n / 100)
  const months = Array.from({ length: 6 }, (_, k) => shift('mon', now, k - 5)).map(m => {
    const l = inPeriod(d.tx, 'mon', m)
    return { month: m.slice(0, 7), income: egp(total(l, 'in')), spent: egp(total(l, 'out')), byType: Object.fromEntries(Object.entries(byCat(l)).map(([c, v]) => [name(c), egp(v)])) }
  }).filter(m => m.income || m.spent)
  return {
    currency: currency(d.meta?.cur), today: now, daysLeftInMonth: daysInMonth(now) - toDate(now).getDate(), balance: egp(balance(d)), months,
    monthlyBudgets: Object.fromEntries(d.cats.filter(c => c.budget && !c.off).map(c => [name(c.id), egp(c.budget)])),
    fixedMonthlyTotal: egp(sum(d.fixed.map(f => f.amt))), iOwe: egp(debtSum(d, 'owe')), owedToMe: egp(debtSum(d, 'owed')),
    monthlySavingGoal: egp(d.meta?.goal ?? 0),
  }
}

export const newest = (l: Tx[]) => [...l].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)

export const debtTx = (d: Data, id: string, role?: 'open' | 'pay') => d.tx.filter(x => x.did === id && (!role || x.role === role))
export const debtTotal = (d: Data, b: Debt) => sum(debtTx(d, b.id, 'open').map(x => x.amt))
export const debtPaid = (d: Data, b: Debt) => sum(debtTx(d, b.id, 'pay').map(x => x.amt))
export const debtLeft = (d: Data, b: Debt) => debtTotal(d, b) - debtPaid(d, b)
export const debtSum = (d: Data, dir: Debt['dir']) => sum(d.debts.filter(b => b.dir === dir).map(b => debtLeft(d, b)))
export const netWorth = (d: Data) => balance(d) + sum(d.assets.map(a => a.val)) + debtSum(d, 'owed') - debtSum(d, 'owe')

export const fixedPaid = (d: Data, f: Fixed, now: string) => d.tx.some(x => x.fid === f.id && samePeriod('mon', x.date, now))
export const fixedDue = (d: Data, f: Fixed, now: string) => {
  const m = fixedPaid(d, f, now) ? shift('mon', now, 1) : now
  return m.slice(0, 8) + p2(Math.min(f.day, daysInMonth(m)))
}

/** The changes that put things back as they are in d. */
export const inverse = (d: Data, ops: Op[]): Op[] =>
  [...ops].reverse().map(o => {
    const v = o.c === 'meta' ? d.meta : (d[o.c] as { id: string }[]).find(x => x.id === o.id) ?? null
    return { c: o.c, id: o.id, v } as Op
  })
export const applyOps = (d: Data, ops: Op[]): Data => {
  const n: Data = { ...d }
  for (const o of ops) {
    if (o.c === 'meta') { n.meta = o.v; continue }
    const rest = (n[o.c] as { id: string }[]).filter(x => x.id !== o.id)
    ;(n as unknown as Record<string, unknown>)[o.c] = o.v ? [...rest, o.v] : rest
  }
  n.cats = [...n.cats].sort((a, b) => a.ord - b.ord)
  return n
}
/** Moves guest records into an account. An account already in use keeps its own starting balance and expense types. */
export const guestOps = (guest: Data, mine: Data): Op[] => {
  const fresh = !mine.meta
  const ops = LISTS.flatMap(c => guest[c].filter(v => fresh || c !== 'cats' || !mine.cats.some(x => x.id === v.id)).map(v => ({ c, id: v.id, v }) as Op))
  return fresh && guest.meta ? [...ops, { c: 'meta', id: 'meta', v: guest.meta }] : ops
}
export const defaultCats = (): Cat[] => DEFAULT_CATS.map((id, i) => ({ id, name: [...T[id]], budget: 0, ord: id === 'other' ? 1e15 : i }))

const isInt = (n: unknown) => Number.isSafeInteger(n)
/** Checks a backup file and turns it into changes, or returns null. */
export const readBackup = (text: string): Op[] | null => {
  try {
    const b = JSON.parse(text)
    if (b?.app !== 'my-money' || !b.data?.meta) return null
    const d = b.data as Data
    if (!ACCS.every(a => isInt(d.meta!.init[a]))) return null
    if (!d.tx.every(x => isInt(x.amt) && x.amt > 0 && /^\d{4}-\d\d-\d\d$/.test(x.date) && ['in', 'out', 'move'].includes(x.type) && ACCS.includes(x.acc) && typeof x.cat === 'string')) return null
    if (!LISTS.every(c => d[c].every(x => typeof x.id === 'string' && x.id && !x.id.includes('/')))) return null
    return [{ c: 'meta', id: 'meta', v: d.meta } as Op, ...LISTS.flatMap(c => d[c].map(v => ({ c, id: v.id, v }) as Op))]
  } catch { return null }
}
