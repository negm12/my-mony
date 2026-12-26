import type { Access } from './money'

export type Acc = 'cash' | 'bank' | 'wallet'
/** Typed by the user (string) or built in as [English, Arabic]. */
export type Name = string | string[]
export type TxType = 'in' | 'out' | 'move'

/** Every amount is in hundredths (100 = 1 pound or dollar), so sums are exact. */
export interface Tx {
  id: string
  at: number // when it was recorded, for ordering within a day
  date: string // yyyy-mm-dd, local
  type: TxType
  amt: number
  cat: string
  acc: Acc
  to?: Acc
  note?: Name
  fid?: string // fixed expense this pays
  did?: string // debt this belongs to
  role?: 'open' | 'pay'
  nb?: boolean // old debt: recorded without changing the balance
}
export interface Debt { id: string; dir: 'owe' | 'owed'; who: string; due: string }
export interface Fixed { id: string; name: Name; amt: number; cat: string; acc: Acc; day: number }
export interface Cat { id: string; name: Name; budget: number; ord: number; off?: boolean }
export interface Asset { id: string; name: Name; val: number }
export interface Meta { id: 'meta'; init: Record<Acc, number>; goal?: number; cur?: string }

export interface Data { tx: Tx[]; debts: Debt[]; fixed: Fixed[]; cats: Cat[]; assets: Asset[]; meta: Meta | null; access: Access | null }
export const LISTS = ['tx', 'debts', 'fixed', 'cats', 'assets'] as const
export type List = (typeof LISTS)[number]
type Row = { tx: Tx; debts: Debt; fixed: Fixed; cats: Cat; assets: Asset; meta: Meta }
/** One change. v = null deletes. */
export type Op = { [K in keyof Row]: { c: K; id: string; v: Row[K] | null } }[keyof Row]

export const emptyData = (): Data => ({ tx: [], debts: [], fixed: [], cats: [], assets: [], meta: null, access: null })
