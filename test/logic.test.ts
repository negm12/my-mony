import { describe, expect, it } from 'vitest'
import * as g from '../src/logic'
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
