import { createContext, use, type ReactNode } from 'react'
import { T, type Key } from './i18n'
import { formatMoney, toDate } from './logic'
import type { Advice } from './ai'
import type { Who } from './cloud'
import { CURRENCIES, currency, type Plan } from './money'
import type { Data, Name, Op, Tx } from './types'
import type { Query, Tab } from './url'

export interface Ctx {
  d: Data
  L: 0 | 1
  setL: (l: 0 | 1) => void
  now: string
  plan: Plan
  save: (ops: Op[], msg?: Key) => void
  /** Opens a form at its own address, over the current screen. null closes it. */
  open: (path: string | null) => void
  go: (t: Tab, query?: Query, replace?: boolean) => void
  leave?: () => Promise<void>
  /** The signed-in person, or null when saving only in this browser. */
  who: Who | null
  cloud: typeof import('./cloud') | null
  /** Reads the signed-in person again after a change to the account. */
  refresh: () => void
  /** Moves records from guest use into this account. */
  adopt: () => void
  /** The last AI answer, kept until the app closes. */
  advice: Advice | null
  setAdvice: (a: Advice | null) => void
}
export const AppCtx = createContext<Ctx>(null!)

export const lang = (L: 0 | 1, code?: string) => {
  const c = currency(code)
  const t = (k: Key) => T[k][L]
  const nm = (n?: Name) => (Array.isArray(n) ? n[L] : n ?? '')
  const fd = (s: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => toDate(s).toLocaleDateString(L ? 'ar-EG-u-nu-latn' : 'en-GB', o)
  return { t, nm, fd, cur: L ? CURRENCIES[c].ar : c }
}
export const useApp = () => {
  const c = use(AppCtx)
  const l = lang(c.L, c.d.meta?.cur)
  const catName = (id: string) => {
    const k = c.d.cats.find(x => x.id === id)
    return k ? l.nm(k.name) : id in T ? l.t(id as Key) : id
  }
  const txName = (x: Tx) => {
    if (x.type === 'move') return l.t('move')
    const b = x.did && c.d.debts.find(z => z.id === x.did)
    if (!b) return catName(x.cat)
    return `${l.t(x.role === 'open' ? (b.dir === 'owe' ? 'd_oo' : 'd_od') : b.dir === 'owe' ? 'd_po' : 'd_pd')} ${b.who}`
  }
  const editTx = (x: Tx) => c.open(`/transactions/${x.id}`)
  return { ...c, ...l, catName, txName, editTx }
}

/** A plain amount. */
export const M = ({ n }: { n: number }) => <span className="num" dir="ltr">{n < 0 ? '−' : ''}{formatMoney(n)}</span>
/** A signed amount: red − for money out, green + for money in. */
export const S = ({ n, k }: { n: number; k: 'in' | 'out' }) => <span className={`num ${k}`} dir="ltr">{!n ? '' : k === 'out' ? '−' : '+'}{formatMoney(n)}</span>
export const Meter = ({ v, over }: { v: number; over?: boolean }) => (
  <span className={`meter block ${over ? 'over' : ''}`}><i style={{ width: `${Math.max(0, Math.min(100, v * 100))}%` }} /></span>
)
export function Seg<K extends string>({ v, items, on }: { v: K; items: [K, ReactNode][]; on: (k: K) => void }) {
  return <div className="seg">{items.map(([k, l]) => <button key={k} type="button" aria-pressed={k === v} onClick={() => on(k)}>{l}</button>)}</div>
}
export function TxRow({ x, noDate }: { x: Tx; noDate?: boolean }) {
  const { t, fd, L, nm, txName, editTx } = useApp()
  const sub = [noDate ? '' : fd(x.date), x.nb ? t('nb') : t(x.acc) + (x.to ? (L ? ' ← ' : ' → ') + t(x.to) : ''), nm(x.note)].filter(Boolean).join(' · ')
  return (
    <li>
      <button onClick={() => editTx(x)}>
        <span className="break-words">{txName(x)}<span className="soft">{sub}</span></span>
        {x.type === 'move' || x.nb ? <M n={x.amt} /> : <S n={x.amt} k={x.type} />}
      </button>
    </li>
  )
}
export const Nothing = () => <li><p className="row soft">{useApp().t('none')}</p></li>
