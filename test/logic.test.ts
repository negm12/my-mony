import { describe, expect, it } from 'vitest'
import * as g from '../src/logic'
import { TRIAL_DAYS, guessCurrency, planOf, prices, yearlySaves } from '../src/money'
import { readReport, readTrx, safeNext, toSearch } from '../src/url'
import { emptyData, type Data, type Tx } from '../src/types'

const tx = (o: Partial<Tx>): Tx => ({ id: Math.random().toString(36), at: 0, date: '2026-12-10', type: 'out', amt: 100, cat: 'food', acc: 'cash', ...o })
const data = (o: Partial<Data> = {}): Data => ({ ...emptyData(), meta: { id: 'meta', init: { cash: 1000_00, bank: 5000_00, wallet: 0 } }, ...o })

describe('amounts', () => {
  it('reads English and Arabic digits as piastres', () => {
    expect(g.parseMoney('1,250.5')).toBe(125050)
    expect(g.parseMoney('١٢٥٠٫٥')).toBe(125050)
    expect(g.parseMoney('.1') + g.parseMoney('.2')).toBe(30)
  })
  it('rejects bad input', () => { for (const v of ['', '.', '-5', 'abc', '1.2.3']) expect(g.parseMoney(v)).toBeNaN() })
  it('shows piastres only when there are some', () => { expect(g.formatMoney(125000)).toBe('1,250'); expect(g.formatMoney(125050)).toBe('1,250.50') })
})
describe('balance', () => {
  const d = data({ tx: [tx({ amt: 200_00 }), tx({ type: 'in', acc: 'bank', amt: 300_00, cat: 'salary' }), tx({ type: 'move', acc: 'bank', to: 'cash', amt: 500_00, cat: '' })] })
  it('follows each place and the total', () => {
    expect(g.balance(d, 'cash')).toBe(1300_00); expect(g.balance(d, 'bank')).toBe(4800_00); expect(g.balance(d)).toBe(6100_00)
  })
  it('does not count moves as spending', () => { expect(g.total(d.tx, 'out')).toBe(200_00) })
})
describe('debts', () => {
  const debt = { id: 'a', dir: 'owe' as const, who: 'Ahmed', due: '' }
  const open = tx({ type: 'in', amt: 3000_00, cat: 'debt', did: 'a', role: 'open' }), pay = tx({ amt: 1000_00, cat: 'debt', did: 'a', role: 'pay' })
  it('change the balance but not income or spending', () => {
    const d = data({ debts: [debt], tx: [open, pay] })
    expect(g.debtLeft(d, debt)).toBe(2000_00); expect(g.balance(d)).toBe(8000_00); expect(g.total(d.tx, 'in')).toBe(0); expect(g.netWorth(d)).toBe(6000_00)
  })
  it('an old debt leaves the balance alone', () => { expect(g.balance(data({ debts: [debt], tx: [{ ...open, nb: true }] }))).toBe(6000_00) })
})
describe('dates', () => {
  it('moves between months and leap days', () => {
    expect(g.shift('mon', '2026-01-31', 1)).toBe('2026-02-01'); expect(g.shift('mon', '2026-01-31', -1)).toBe('2025-12-01'); expect(g.daysInMonth('2028-02-10')).toBe(29)
  })
  it('a fixed expense on day 31 fits short months and moves on once paid', () => {
    const f = { id: 'f', name: 'Rent', amt: 1, cat: 'home_c', acc: 'bank' as const, day: 31 }
    expect(g.fixedDue(data(), f, '2026-02-10')).toBe('2026-02-28')
    expect(g.fixedDue(data({ tx: [tx({ fid: 'f', date: '2026-02-01' })] }), f, '2026-02-10')).toBe('2026-03-31')
  })
})
describe('changes', () => {
  it('undo restores edits, additions and deletions', () => {
    const a = tx({ id: 'a' }), d = data({ tx: [a] })
    const ops = [{ c: 'tx' as const, id: 'a', v: { ...a, amt: 5 } }, { c: 'tx' as const, id: 'b', v: tx({ id: 'b' }) }]
    expect(g.applyOps(g.applyOps(d, ops), g.inverse(d, ops)).tx).toEqual([a])
    const del = [{ c: 'tx' as const, id: 'a', v: null }]
    expect(g.applyOps(g.applyOps(d, del), g.inverse(d, del)).tx).toEqual([a])
  })
  it('a backup round-trips, and a foreign file is refused', () => {
    const d = data({ tx: [tx({ id: 'a' })], cats: g.defaultCats() })
    expect(g.applyOps(emptyData(), g.readBackup(JSON.stringify({ app: 'my-money', data: d }))!)).toEqual(d)
    expect(g.readBackup('{}')).toBeNull(); expect(g.readBackup('nope')).toBeNull()
  })
})

describe('advice', () => {
  const now = '2026-12-10'
  const old = [tx({ type: 'in', cat: 'salary', amt: 9000_00, date: '2026-11-01' }), tx({ type: 'in', cat: 'extra', amt: 2000_00, date: '2026-11-20' }), tx({ amt: 1000_00, date: '2026-11-05' }), tx({ amt: 7000_00, cat: 'shop', date: '2026-11-25' })]
  it('explains a shortfall by what changed from the same days before', () => {
    const e = g.explain(data({ tx: [...old, tx({ type: 'in', cat: 'salary', amt: 4000_00, date: '2026-12-01' }), tx({ amt: 6000_00, date: '2026-12-05' })] }), 'mon', now, now)
    expect(e.net).toBe(-2000_00)
    expect(e.reasons.map(r => [r.k, r.cat, r.v])).toEqual([['incDown', undefined, 5000_00], ['catUp', 'food', 5000_00]])
    expect(e.later).toBe(2000_00) // extra work arrived on the 20th last month
  })
  it('explains savings', () => {
    const e = g.explain(data({ tx: [...old, tx({ type: 'in', cat: 'salary', amt: 9500_00, date: '2026-12-01' }), tx({ amt: 200_00, date: '2026-12-05' })] }), 'mon', now, now)
    expect(e.reasons.map(r => [r.k, r.v])).toEqual([['catDown', 800_00], ['incUp', 500_00]])
  })
  it('without earlier records, names the biggest expenses', () => {
    const e = g.explain(data({ tx: [tx({ amt: 300_00 }), tx({ amt: 100_00, cat: 'bills' })] }), 'mon', now, now)
    expect(e.reasons.map(r => [r.k, r.cat, r.share])).toEqual([['share', 'food', 0.75], ['share', 'bills', 0.25]])
  })
  it('sends the AI no people, notes or places', () => {
    const d = data({ cats: g.defaultCats(), debts: [{ id: 'a', dir: 'owe', who: 'Ahmed', due: '' }], tx: [tx({ note: 'secret note' }), tx({ type: 'in', cat: 'debt', did: 'a', role: 'open', amt: 50_00 })] })
    const s = JSON.stringify(g.aiSummary(d, now, x => x))
    for (const w of ['Ahmed', 'secret', 'cash', 'bank']) expect(s).not.toContain(w)
    expect(s).toContain('"iOwe":50')
  })
})

describe('guest records', () => {
  const guest = data({ tx: [tx({ id: 'g', cat: 'mine' })], cats: [{ id: 'food', name: 'F', budget: 5, ord: 0 }, { id: 'mine', name: 'M', budget: 0, ord: 1 }] })
  it('fill a new account completely', () => { expect(g.applyOps(emptyData(), g.guestOps(guest, emptyData()))).toEqual(guest) })
  it('join an account in use without changing its balance start or types', () => {
    const mine = data({ meta: { id: 'meta', init: { cash: 7, bank: 0, wallet: 0 } }, tx: [tx({ id: 'a' })], cats: [{ id: 'food', name: 'Mine', budget: 9, ord: 0 }] })
    const r = g.applyOps(mine, g.guestOps(guest, mine))
    expect(r.meta).toEqual(mine.meta); expect(r.tx.map(x => x.id)).toEqual(['a', 'g']); expect(r.cats.map(c => c.name)).toEqual(['Mine', 'M'])
  })
})
describe('addresses', () => {
  const p = (s: string) => new URLSearchParams(s)
  it('filters survive a round trip', () => {
    const f = { year: '2026', month: '12', type: 'debit' as const, cat: 'food', place: 'cash' as const, debt: '', q: 'قهوة & snacks' }
    expect(readTrx(p(toSearch(f)))).toEqual(f)
    expect(toSearch({ year: '', q: undefined })).toBe('')
  })
  it('bad values fall back', () => {
    expect(readTrx(p('year=x&month=13&type=zzz&place=mars'))).toEqual({ year: '', month: '', type: '', cat: '', place: '', debt: '', q: '' })
    for (const d of ['2026-02-31', '2099-01-01', 'x']) expect(readReport(p(`period=year&date=${d}`), '2026-12-10')).toEqual({ per: 'yr', at: '2026-12-10' })
    expect(readReport(p('period=day&date=2026-12-01'), '2026-12-10')).toEqual({ per: 'day', at: '2026-12-01' })
  })
  it('sign-in returns only to this app', () => {
    expect(safeNext('/reports?period=year')).toBe('/reports?period=year')
    for (const v of [null, 'https://evil.com', '//evil.com', '/\\evil.com', 'javascript:1', '/login?next=/x']) expect(safeNext(v)).toBe('/')
  })
})

describe('plans', () => {
  const day = 864e5, now = 1e12
  it('free period, then read only, unless paid', () => {
    expect(planOf(null, now).k).toBe('open')
    expect(planOf({ start: now, paid: 0 }, now)).toMatchObject({ k: 'trial', days: TRIAL_DAYS })
    expect(planOf({ start: now - TRIAL_DAYS * day, paid: 0 }, now).k).toBe('ended')
    expect(planOf({ start: 0, paid: now + day }, now)).toMatchObject({ k: 'paid', days: 1 })
    expect(planOf({ start: 0, paid: now - day }, now).k).toBe('ended')
  })
  it('prices', () => {
    expect(prices('EGP')).toEqual({ cur: 'EGP', monthly: 20, yearly: 170 }); expect(prices('SAR')).toEqual({ cur: 'USD', monthly: 1, yearly: 10 })
    expect([yearlySaves(prices('EGP')), yearlySaves(prices('USD'))]).toEqual([29, 17])
  })
  it('currency from the place, not the language', () => { expect([guessCurrency('Africa/Cairo'), guessCurrency('Europe/Paris'), guessCurrency('Asia/Tokyo')]).toEqual(['EGP', 'EUR', 'USD']) })
  it('the rules use the same free period', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('firestore.rules', 'utf8')).toContain(`duration.value(${TRIAL_DAYS}, 'd')`)
  })
})
