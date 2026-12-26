import { ACCS, iso, toDate, type Period } from './logic'
import type { Acc } from './types'

export type Tab = 'home' | 'trx' | 'reports' | 'debts' | 'exp' | 'own' | 'plan' | 'plans'
export const PATHS: Record<Tab, string> = { home: '/', trx: '/transactions', reports: '/reports', debts: '/debts', exp: '/expenses', own: '/own', plan: '/plan', plans: '/plans' }

/** Query values, with empty ones left out so addresses stay short. */
export type Query = Record<string, string | null | undefined>
export const toSearch = (q: Query) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v)
  const s = p.toString()
  return s ? `?${s}` : ''
}

// Everything read from an address can be typed by anyone, so unknown values fall back to the default.
const oneOf = <V extends string>(v: string | null, all: readonly V[]): V | '' => (all.includes(v as V) ? (v as V) : '')

export const TYPES = ['debit', 'credit', 'debts'] as const
/** /transactions?year=2026&month=12&type=debit&cat=food&place=cash&debt=id&q=lunch */
export interface TrxFilter { year: string; month: string; type: (typeof TYPES)[number] | ''; cat: string; place: Acc | ''; debt: string; q: string }
export const readTrx = (p: URLSearchParams): TrxFilter => ({
  year: /^\d{4}$/.test(p.get('year') ?? '') ? p.get('year')! : '',
  month: /^(0[1-9]|1[0-2]|none)$/.test(p.get('month') ?? '') ? p.get('month')! : '',
  type: oneOf(p.get('type'), TYPES),
  cat: p.get('cat') ?? '',
  place: oneOf(p.get('place'), ACCS),
  debt: p.get('debt') ?? '',
  q: (p.get('q') ?? '').slice(0, 100),
})

const PERIODS = { day: 'day', month: 'mon', year: 'yr' } as const
export const periodName = (p: Period) => (p === 'day' ? 'day' : p === 'mon' ? 'month' : 'year')
/** /reports?period=month&date=2026-12-01 */
export const readReport = (p: URLSearchParams, now: string): { per: Period; at: string } => {
  const d = p.get('date') ?? ''
  const real = /^\d{4}-\d\d-\d\d$/.test(d) && iso(toDate(d)) === d && d <= now
  return { per: PERIODS[oneOf(p.get('period'), ['day', 'month', 'year']) || 'month'], at: real ? d : now }
}

/** Where to go after signing in. Only addresses inside this app are accepted. */
export const safeNext = (v: string | null) => (v && /^\/(?![/\\])/.test(v) && !/^\/(login|signup|forgot|welcome)\b/.test(v) ? v : '/')
