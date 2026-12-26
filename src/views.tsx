import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { useSearchParams } from 'react-router'
import { TopExpenses, Why } from './advice'
import { M, Meter, Nothing, S, Seg, TxRow, useApp } from './ctx'
import { GuestCard, LockOffer } from './forms'
import type { Key } from './i18n'
import * as g from './logic'
import type { Period } from './logic'
import type { Acc, Tx } from './types'
import { periodName, readReport, readTrx, type TrxFilter } from './url'

function BalanceLine() {
  const { d, t, fd, now, cur } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const [i, setI] = useState<number | null>(null)
  useEffect(() => {
    const ro = new ResizeObserver(() => setW(box.current?.clientWidth ?? 0))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  const pts = useMemo(() => {
    const by: Record<string, number> = {}
    for (const x of d.tx) by[x.date] = (by[x.date] ?? 0) + g.effect(x)
    let b = g.balance(d)
    const out: { date: string; v: number }[] = []
    for (let k = 0; k < 30; k++) { const date = g.plus(now, -k); out.unshift({ date, v: b }); b -= by[date] ?? 0 }
    return out
  }, [d, now])
  const h = 170, lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v))
  const X = (k: number) => (k / 29) * (w - 24) + 12
  const Y = (v: number) => (hi === lo ? h / 2 : h - 34 - ((v - lo) / (hi - lo)) * (h - 60))
  const path = pts.map((p, k) => `${X(k)},${Y(p.v)}`).join('L')
  const move = (e: PointerEvent<SVGSVGElement>) =>
    setI(Math.max(0, Math.min(29, Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - 12) / (w - 24)) * 29))))
  const at = i ?? 29
  return (
    <>
      <p className="read">{i == null ? t('last30') : <>{fd(pts[i].date, { weekday: 'short', day: 'numeric', month: 'short' })}: <M n={pts[i].v} /> {cur}</>}</p>
      <div className="chart" ref={box}>
        <svg role="img" aria-label={t('last30')} onPointerMove={move} onPointerDown={move}>
          {w > 0 && <>
            <path d={`M12,${h}L${path}L${X(29)},${h}Z`} fill="#8f7aa8" opacity=".28" />
            <path d={`M${path}`} fill="none" stroke="#ff8fa3" strokeWidth="2.5" strokeLinejoin="round" />
            {i != null && <line x1={X(i)} x2={X(i)} y1="0" y2={h} stroke="#c3b3d0" />}
            <circle r="6" cx={X(at)} cy={Y(pts[at].v)} fill="#ff8fa3" stroke="#1a0f1f" strokeWidth="2" />
            <text x="16" y={h - 9} fill="#c3b3d0" fontSize="13">{fd(pts[0].date)}</text>
            <text x={w - 16} y={h - 9} textAnchor="end" fill="#c3b3d0" fontSize="13">{t('today')}</text>
          </>}
        </svg>
      </div>
    </>
  )
}

export function Home() {
  const { d, t, nm, fd, cur, now, go, open, L } = useApp()
  const bal = g.balance(d)
  const lost = g.byCat(g.inPeriod(d.tx, 'mon', now)).missing ?? 0
  const soon = g.plus(now, 14)
  const next = [
    ...d.fixed.map(f => ({ key: f.id, date: g.fixedDue(d, f, now), name: nm(f.name), v: f.amt, k: 'out' as const, late: 'latef' as Key, pay: () => open(`/transactions/new?fixed=${f.id}`) })),
    ...d.debts.filter(b => b.due && g.debtLeft(d, b) > 0).map(b => ({ key: b.id, date: b.due, name: b.who, v: g.debtLeft(d, b), k: b.dir === 'owe' ? ('out' as const) : ('in' as const), late: 'late' as Key, pay: () => open(`/debts/${b.id}/pay`) })),
  ].filter(x => x.date <= soon).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5)
  const periods: [Key, Period][] = [['today', 'day'], ['month', 'mon'], ['year', 'yr']]
  return (
    <>
      <section className="mt-5!">
        <p className="soft">{t('bal')}</p>
        <p className="big"><M n={bal} /><small>{cur}</small></p>
        <BalanceLine />
        <div className="three">
          {periods.map(([k, p]) => {
            const l = g.inPeriod(d.tx, p, now)
            return (
              <button key={p} onClick={() => go('reports', { period: periodName(p) })}>
                <span className="soft">{t(k)}</span>
                <b><S n={g.total(l, 'out')} k="out" /></b>
                <span className="soft">{t('spent')}<br /><S n={g.total(l, 'in')} k="in" /> {t('came')}</span>
              </button>
            )
          })}
        </div>
      </section>
      <GuestCard />
      <LockOffer />
      {lost > 0 && (
        <div className="alert row wrap">
          <div className="flex-[1_1_220px]"><b><M n={lost} /> {cur} {t('lost')}</b><p>{t('lostp')}</p></div>
          <button onClick={() => open('/check')}>{t('check')}</button>
        </div>
      )}
      <div className="two"><TopExpenses /><Why per="mon" at={now} /></div>
      {d.tx.length > 0 && <button className="main mt-6" onClick={() => go('plan')}>{t('planb')}</button>}
      {next.length > 0 && (
        <section>
          <h2>{t('up')}</h2>
          <ul>{next.map(x => (
            <li key={x.key}><div className="row">
              <span className="break-words">{x.name}<span className={`soft ${x.date < now ? 'out' : ''}`}>{x.date < now ? t(x.late) + ' ' : ''}{fd(x.date)}</span></span>
              <span className="row"><S n={x.v} k={x.k} /><button onClick={x.pay}>{t(x.k === 'out' ? 'payb' : 'getb')}</button></span>
            </div></li>
          ))}</ul>
        </section>
      )}
      <div className="two">
        <section>
          <h2>{t('where')}</h2>
          <ul>
            {g.ACCS.map(a => <li key={a}><div className="row"><span>{t(a)}</span><M n={g.balance(d, a)} /></div></li>)}
            <li><button onClick={() => go('own')}><span>{t('own')} {L ? '←' : '→'}<span className="soft">{t('net')}</span></span><M n={g.netWorth(d)} /></button></li>
          </ul>
          {!lost && <button className="link" onClick={() => open('/check')}>{t('check')}</button>}
        </section>
        <section>
          <h2>{t('recent')}</h2>
          {d.tx.length ? <>
            <ul>{g.newest(d.tx).slice(0, 7).map(x => <TxRow key={x.id} x={x} />)}</ul>
            <button className="link" onClick={() => go('trx')}>{t('alltrx')}</button>
          </> : <p className="soft mt-3">{t('empty')}</p>}
        </section>
      </div>
    </>
  )
}

export function Transactions() {
  const { d, t, fd, nm, now, txName, catName, go } = useApp()
  const f = readTrx(useSearchParams()[0])
  const years = [...new Set([...d.tx.map(x => x.date.slice(0, 4)), now.slice(0, 4), ...(f.year ? [f.year] : [])])].sort().reverse()
  const year = f.year || years[0]
  // Each change is a new step in the history, so Back returns to the previous search.
  const set = (p: Partial<TrxFilter>, replace = false) => go('trx', { ...f, month: '', ...p }, replace)

  // Typing stays instant; the address follows once the person pauses, as one history step per search.
  const [text, setText] = useState(f.q)
  const wrote = useRef(f.q), timer = useRef(0)
  useEffect(() => { if (f.q !== wrote.current) { wrote.current = f.q; setText(f.q) } }, [f.q])
  useEffect(() => () => clearTimeout(timer.current), [])
  const type = (v: string) => {
    setText(v); clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (location.pathname !== '/transactions') return // a form was opened meanwhile
      wrote.current = v; set({ q: v }, !!f.q && !!v)
    }, 300)
  }
  const q = text.trim().toLowerCase()
  const inYear = d.tx.filter(x => x.date.startsWith(year))
  const cats = [...new Set([...inYear.map(x => x.cat), f.cat])].filter(Boolean).map(id => ({ id, name: catName(id) })).sort((a, b) => a.name.localeCompare(b.name))
  const debt = d.debts.find(b => b.id === f.debt)
  const list = g.newest(inYear.filter(x =>
    (!f.type || (f.type === 'debts' ? x.cat === 'debt' : x.type === (f.type === 'debit' ? 'out' : 'in') && !x.nb)) &&
    (!f.cat || x.cat === f.cat) && (!f.place || x.acc === f.place || x.to === f.place) && (!f.debt || x.did === f.debt) &&
    (!q || `${txName(x)} ${t(x.acc)} ${x.to ? t(x.to) : ''} ${nm(x.note)} ${x.amt / 100}`.toLowerCase().includes(q))))
  const months = Object.entries(Object.groupBy(list, x => x.date.slice(0, 7))) as [string, Tx[]][]
  const net = g.flow(list, 'in') - g.flow(list, 'out')
  return (
    <section className="mt-5!">
      <h2>{t('trxs')}</h2>
      <div className="years">{years.map(y => <button key={y} aria-pressed={y === year} onClick={() => set({ year: y })}>{y}</button>)}</div>
      <div className="three mt-4 mb-2">
        <div><span className="soft">{t('credit')}</span><b><S n={g.flow(list, 'in')} k="in" /></b></div>
        <div><span className="soft">{t('debit')}</span><b><S n={g.flow(list, 'out')} k="out" /></b></div>
        <div><span className="soft">{t('net1')}</span><b><M n={net} /></b></div>
      </div>
      <p className="soft mb-4">{t('trxnote')}</p>
      <Seg v={f.type || 'all'} items={[['all', t('all')], ['debit', t('debit')], ['credit', t('credit')], ['debts', t('debts')]]} on={k => set({ type: k === 'all' ? '' : k })} />
      <input type="search" id="q" className="mt-3 bg-panel" placeholder={t('search')} aria-label={t('search')} value={text} onChange={e => type(e.target.value)} />
      <div className="pair mt-3">
        <select id="cat" className="bg-panel" aria-label={t('type')} value={f.cat} onChange={e => set({ cat: e.target.value })}><option value="">{t('allcats')}</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select id="place" className="bg-panel" aria-label={t('place')} value={f.place} onChange={e => set({ place: e.target.value as Acc | '' })}><option value="">{t('allplaces')}</option>{g.ACCS.map(a => <option key={a} value={a}>{t(a)}</option>)}</select>
      </div>
      {(f.type || f.cat || f.place || f.debt || text) && (
        <div className="row mt-2"><span className="break-words">{debt && `${t('debt')}: ${debt.who}`}</span><button className="link flex-none" onClick={() => { clearTimeout(timer.current); wrote.current = ''; setText(''); go('trx', { year: f.year }) }}>{t('clearf')}</button></div>
      )}
      <ul>
        {months.map(([k, a], i) => {
          const on = f.month ? f.month === k.slice(5) : q ? i < 3 : i === 0
          const days = Object.entries(Object.groupBy(a, x => x.date)) as [string, Tx[]][]
          return (
            <li className="mon" key={k}>
              <button className="mh" aria-expanded={on} onClick={() => set({ month: on ? 'none' : k.slice(5) })}>
                <span><b>{fd(k + '-01', { month: 'long' })}</b><span className="soft">{a.length === 1 ? t('one') : `${a.length} ${t('recs')}`}</span></span>
                <span><S n={g.flow(a, 'in')} k="in" /><S n={g.flow(a, 'out')} k="out" /></span>
              </button>
              {on && <ul>{days.map(([day, l]) => {
                const z = g.flow(l, 'in') - g.flow(l, 'out')
                return [
                  <li className="day" key={day}><span>{fd(day, { weekday: 'long', day: 'numeric', month: 'short' })}</span>{z !== 0 && <S n={Math.abs(z)} k={z < 0 ? 'out' : 'in'} />}</li>,
                  ...l.map(x => <TxRow key={x.id} x={x} noDate />),
                ]
              })}</ul>}
            </li>
          )
        })}
        {!months.length && <Nothing />}
      </ul>
    </section>
  )
}

export function Reports() {
  const { d, t, fd, cur, now, L, open, go, catName } = useApp()
  const { per, at } = readReport(useSearchParams()[0], now)
  // The chosen bar belongs to one period, so it resets when the address changes.
  const [picked, setPicked] = useState<{ key: string; k: number } | null>(null)
  const key = per + at, pick = picked?.key === key ? picked.k : null
  const setPick = (k: number) => setPicked({ key, k })
  const isNow = g.samePeriod(per, at, now)
  const l = g.inPeriod(d.tx, per, at)
  const out = g.total(l, 'out'), inc = g.total(l, 'in')
  const duo = per === 'yr'
  const slots: { p: Period; date: string; tick: string | number; name: string }[] =
    per === 'yr' ? Array.from({ length: 12 }, (_, k) => { const date = `${at.slice(0, 5)}${String(k + 1).padStart(2, '0')}-01`; return { p: 'mon', date, tick: fd(date, { month: 'narrow' }), name: fd(date, { month: 'long' }) } })
    : per === 'mon' ? Array.from({ length: g.daysInMonth(at) }, (_, k) => { const date = g.plus(g.periodStart('mon', at), k); return { p: 'day', date, tick: !k || (k + 1) % 5 === 0 ? k + 1 : '', name: fd(date, { weekday: 'short', day: 'numeric', month: 'short' }) } })
    : Array.from({ length: 7 }, (_, k) => { const date = g.plus(at, k - 6); return { p: 'day', date, tick: fd(date, { weekday: 'short' }), name: fd(date, { weekday: 'long', day: 'numeric', month: 'short' }) } })
  const bars = slots.map(s => { const a = g.inPeriod(d.tx, s.p, s.date); return { ...s, out: g.total(a, 'out'), inc: g.total(a, 'in') } })
  const max = Math.max(1, ...bars.map(b => (duo ? Math.max(b.out, b.inc) : b.out)))
  const sel = pick ?? (per === 'day' ? 6 : null)

  const cats = g.byCat(l)
  if (per === 'mon') for (const c of d.cats) if (c.budget && !c.off) cats[c.id] ??= 0
  const rows = Object.entries(cats).sort((a, b) => b[1] - a[1])
  const top = Math.max(1, ...rows.map(r => r[1]))

  const first = d.tx.reduce((a, x) => (x.date < a ? x.date : a), now)
  const start = g.periodStart(per, at)
  const end = isNow ? now : g.plus(g.shift(per, at, 1), -1)
  const days = Math.max(1, g.daysBetween(first > start ? first : start, end) + 1)
  const biggest = g.spending(l).sort((a, b) => b.amt - a.amt)[0]
  const small = g.spending(l).filter(x => x.amt < g.smallOf(d))
  const prev = g.compare(d, per, at, now).prev, before = prev ? g.total(prev, 'out') : 0
  const change = before ? Math.round((out / before - 1) * 100) : null
  const step = (n: number) => { const to = g.shift(per, at, n); go('reports', { period: periodName(per), date: g.samePeriod(per, to, now) ? '' : to }) }
  const label = fd(at, per === 'day' ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : per === 'mon' ? { month: 'long', year: 'numeric' } : { year: 'numeric' })
  return (
    <>
      <section className="mt-5!">
        <Seg v={per} items={[['day', t('day')], ['mon', t('mon')], ['yr', t('yr')]]} on={p => go('reports', { period: periodName(p) })} />
        <div className="row my-4">
          <button onClick={() => step(-1)} aria-label={t('prev')}>{L ? '→' : '←'}</button>
          <h2>{label}</h2>
          <button onClick={() => step(1)} aria-label={t('next')} disabled={isNow} className="disabled:opacity-35">{L ? '←' : '→'}</button>
        </div>
        <div className="three">
          <div><span className="soft">{t('expense')}</span><b><S n={out} k="out" /></b></div>
          <div><span className="soft">{t('income')}</span><b><S n={inc} k="in" /></b></div>
          <div><span className="soft">{t('left')}</span><b><M n={inc - out} /></b></div>
        </div>
      </section>
      <section>
        <h2>{t(duo ? 'inout' : 'spentby')}</h2>
        <p className="read mt-1">{sel == null ? t('tap') : <>{bars[sel].name}: {duo && <><S n={bars[sel].inc} k="in" /> </>}<S n={bars[sel].out} k="out" /> {cur}</>}</p>
        {duo && <div className="key"><span><i />{t('income')}</span><span><i />{t('expense')}</span></div>}
        <div className={`bars ${duo ? 'duo' : ''}`}>
          {bars.map((b, k) => (
            <button key={b.date} aria-pressed={k === sel} aria-label={`${b.name}: ${g.formatMoney(b.out)}`} title={`${b.name}: ${g.formatMoney(b.out)}`} onClick={() => setPick(k)}>
              {duo && <i style={{ height: `${(b.inc / max) * 100}%` }} />}
              <i style={{ height: `${(b.out / max) * 100}%` }} />
            </button>
          ))}
        </div>
        <div className="ax">{bars.map(b => <span key={b.date}>{b.tick}</span>)}</div>
        <details>
          <summary>{t('table')}</summary>
          <table><tbody>{bars.map(b => <tr key={b.date}><td>{b.name}</td>{duo && <td><S n={b.inc} k="in" /></td>}<td><S n={b.out} k="out" /></td></tr>)}</tbody></table>
        </details>
      </section>
      {per !== 'day' && <Why per={per} at={at} />}
      <div className="two">
        <section>
          <h2>{t('bycat')}</h2>
          {rows.map(([c, v]) => {
            const cat = d.cats.find(x => x.id === c), b = per === 'mon' ? cat?.budget ?? 0 : 0, over = b > 0 && v > b
            return (
              <button className="cat" key={c} onClick={() => (c === 'missing' ? open('/check') : cat && open(`/expenses/types/${c}`))}>
                <span className="row"><span>{catName(c)}</span><M n={v} /></span>
                <Meter v={v / (b || top)} over={over || c === 'missing'} />
                {b > 0 && <span className="soft">{over ? <>{t('over')} <M n={v - b} /></> : <><M n={b - v} /> {t('leftb')} {t('of')} <M n={b} /></>}</span>}
              </button>
            )
          })}
          {!rows.length && <p className="soft mt-2">{t('none')}</p>}
        </section>
        <section>
          <h2>{t('facts')}</h2>
          <ul className="[&_.row>span:last-child]:text-end">
            <li><div className="row"><span>{t('avg')}</span><span><M n={Math.round(out / days / 100) * 100} /></span></div></li>
            <li><div className="row"><span>{t('biggest')}</span><span>{biggest ? <><M n={biggest.amt} /> <span className="soft">{catName(biggest.cat)}, {fd(biggest.date)}</span></> : <M n={0} />}</span></div></li>
            <li><div className="row"><span>{t('small').replace('{n}', String(g.smallOf(d) / 100))}</span><span><M n={g.sum(small.map(x => x.amt))} /> <span className="soft">{small.length} {t('times')}</span></span></div></li>
            <li><div className="row"><span>{t('unacc')}</span><span><M n={cats.missing ?? 0} /></span></div></li>
            <li><div className="row"><span>{t('vs')}</span>{change == null ? <span className="soft">{t('same0')}</span> : <span className={`num ${change > 0 ? 'out' : change < 0 ? 'in' : ''}`} dir="ltr">{change > 0 ? '+' : change < 0 ? '−' : ''}{Math.abs(change)}%</span>}</div></li>
          </ul>
        </section>
      </div>
    </>
  )
}

export function Debts() {
  const { d, t, fd, now, open, go } = useApp()
  const dirs = ['owe', 'owed'] as const
  return (
    <>
      <section className="mt-5!">
        <div className="pair">{dirs.map(k => <div key={k}><p className="soft">{t(k)}</p><p className={`big text-[clamp(34px,10vw,64px)]! ${k === 'owe' ? 'out' : 'in'}`}><M n={g.debtSum(d, k)} /></p></div>)}</div>
        <p className="soft my-4">{t('debtnote')}</p>
        <button className="main" onClick={() => open('/debts/new')}>{t('adddebt')}</button>
      </section>
      <div className="two">
        {dirs.map(k => {
          const l = d.debts.filter(b => b.dir === k).map(b => ({ b, left: g.debtLeft(d, b) }))
            .sort((a, z) => +!a.left - +!z.left || (a.b.due || '9').localeCompare(z.b.due || '9'))
          return (
            <section key={k}>
              <h2>{t(k)}</h2>
              <ul>
                {l.map(({ b, left }) => {
                  const all = g.debtTotal(d, b), paid = g.debtPaid(d, b), late = left > 0 && b.due && b.due < now, txs = g.debtTx(d, b.id)
                  return (
                    <li key={b.id} className="py-3.5">
                      <div className="row"><b className="font-semibold break-words">{b.who}</b><span className={left ? (k === 'owe' ? 'out' : 'in') : ''}><M n={left} /></span></div>
                      <Meter v={paid / (all || 1)} />
                      <div className="row">
                        <span className="soft"><M n={paid} /> {t('paid')} {t('of')} <M n={all} />{left > 0 && b.due && <><br /><span className={late ? 'out' : ''}>{t(late ? 'late' : 'due')} {fd(b.due)}</span></>}</span>
                        {left > 0 ? <button onClick={() => open(`/debts/${b.id}/pay`)}>{t('pay')}</button> : <span className="in">{t('settled')}</span>}
                      </div>
                      <button className="link" onClick={() => go('trx', { debt: b.id, year: g.newest(txs)[0]?.date.slice(0, 4) })}>{t('trxs')} ({txs.length})</button>
                    </li>
                  )
                })}
                {!l.length && <Nothing />}
              </ul>
            </section>
          )
        })}
      </div>
    </>
  )
}

export function Expenses() {
  const { d, t, nm, fd, cur, now, open } = useApp()
  const by = g.byCat(g.inPeriod(d.tx, 'mon', now))
  const cats = d.cats.filter(c => !c.off), set = cats.filter(c => c.budget)
  const plan = g.sum(set.map(c => c.budget)), used = g.sum(set.map(c => by[c.id] ?? 0)), left = plan - used
  const days = g.daysInMonth(now) - g.toDate(now).getDate() + 1
  return (
    <>
      <section className="mt-5!">
        {plan ? <>
          <p className="soft">{t('leftm')}</p>
          <p className={`big ${left < 0 ? 'out' : ''}`}><M n={left} /><small>{cur}</small></p>
          <div className="mt-4"><Meter v={used / plan} over={left < 0} /></div>
          <p className="soft"><M n={used} /> {t('spent')} {t('of')} <M n={plan} />{left > 0 && <>. <M n={Math.floor(left / days / 100) * 100} /> {t('perday')}</>}</p>
        </> : <p>{t('nobt')}</p>}
      </section>
      <div className="two">
        <section>
          <h2>{t('types')}</h2>
          {cats.map(c => {
            const v = by[c.id] ?? 0, over = c.budget > 0 && v > c.budget
            return (
              <button className="cat" key={c.id} onClick={() => open(`/expenses/types/${c.id}`)}>
                <span className="row"><span className="break-words">{nm(c.name)}</span><M n={v} /></span>
                {c.budget > 0 && <Meter v={v / c.budget} over={over} />}
                <span className="soft">{!c.budget ? t('nobud') : over ? <>{t('over')} <M n={v - c.budget} /></> : <><M n={c.budget - v} /> {t('leftb')} {t('of')} <M n={c.budget} /></>}</span>
              </button>
            )
          })}
          <button className="main mt-3" onClick={() => open('/expenses/types/new')}>{t('addtype')}</button>
        </section>
        <section>
          <h2>{t('fixed')}</h2>
          <ul>
            {d.fixed.map(f => {
              const paid = g.fixedPaid(d, f, now), due = g.fixedDue(d, f, now), late = due < now
              return (
                <li key={f.id}><div className="row p-0!">
                  <button className="flex-1 bg-transparent px-0 py-3 text-start" onClick={() => open(`/expenses/fixed/${f.id}`)}>
                    <span className="break-words">{nm(f.name)}<span className={`soft ${late ? 'out' : ''}`}>{t(paid ? 'recd' : late ? 'latef' : 'due')} {fd(due)}</span></span>
                  </button>
                  <S n={f.amt} k="out" />
                  {!paid && <button onClick={() => open(`/transactions/new?fixed=${f.id}`)}>{t('payb')}</button>}
                </div></li>
              )
            })}
            {!d.fixed.length && <Nothing />}
          </ul>
          <button className="main mt-4" onClick={() => open('/expenses/fixed/new')}>{t('addfix')}</button>
        </section>
      </div>
    </>
  )
}

export function Own() {
  const { d, t, nm, cur, L, go, open } = useApp()
  const rows: [Key, number][] = [['money', g.balance(d)], ['assets', g.sum(d.assets.map(a => a.val))], ['owed', g.debtSum(d, 'owed')], ['owe', -g.debtSum(d, 'owe')]]
  const max = Math.max(1, ...rows.map(r => Math.abs(r[1])))
  return (
    <>
      <section className="mt-3!">
        <button className="link" onClick={() => go('home')}>{L ? '→' : '←'} {t('back')}</button>
        <p className="soft">{t('net')}</p>
        <p className="big"><M n={g.netWorth(d)} /><small>{cur}</small></p>
        <div className="mt-5">{rows.map(([k, v]) => <div className="cat" key={k}><div className="row"><span>{t(k)}</span><M n={v} /></div><Meter v={Math.abs(v) / max} over={v < 0} /></div>)}</div>
      </section>
      <section>
        <h2>{t('assets')}</h2>
        <ul>{d.assets.map(a => <li key={a.id}><button onClick={() => open(`/own/${a.id}`)}><span className="break-words">{nm(a.name)}</span><M n={a.val} /></button></li>)}{!d.assets.length && <Nothing />}</ul>
        <button className="main mt-4" onClick={() => open('/own/new')}>{t('addasset')}</button>
      </section>
    </>
  )
}
