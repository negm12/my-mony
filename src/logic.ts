import type { Acc, Cat, Data, Debt, Fixed, Op, Tx, TxType } from './types'
import { LISTS } from './types'
import { T } from './i18n'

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
