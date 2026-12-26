import { useState } from 'react'
import { M, Meter, useApp } from './ctx'
import { appCheckSiteKey } from './firebase.config'
import type { Advice } from './ai'
import type { Key } from './i18n'
import * as g from './logic'
import type { Period } from './logic'

/** Short or saving, with the reasons. */
export function Why({ per, at }: { per: Period; at: string }) {
  const { d, t, cur, now, catName } = useApp()
  const e = g.explain(d, per, at, now)
  if (!e.inc && !e.out) return null
  const bad = e.net < 0
  return (
    <section>
      <h2>{t(!e.net ? 'why' : bad ? 'whyshort' : 'whysave')}</h2>
      {!e.net ? <p className="mt-2">{t('even')}</p> : <>
        <p className="mt-2">{t(bad ? 'shortby' : 'savedby')} <span className={`text-xl font-medium ${bad ? 'out' : 'in'}`}><M n={Math.abs(e.net)} /> {cur}</span>{per === 'mon' && g.samePeriod('mon', at, now) && <> {t('sofar')}</>}</p>
        <ul>
          {e.reasons.map(r => (
            <li key={r.k + r.cat}><div className="row">
              <span className="break-words">{r.cat ? catName(r.cat) : t('income')}<span className="soft">{r.k === 'share' ? `${Math.round(r.share! * 100)}% ${t('ofspend')}` : t(r.k === 'incUp' || r.k === 'catUp' ? 'morep' : 'lessp')}</span></span>
              <span className={bad ? 'out' : 'in'}><M n={r.v} /></span>
            </div></li>
          ))}
          {!bad && !e.reasons.length && <li><p className="row">{t('covers')}</p></li>}
        </ul>
        {e.later > 0 && <p className="soft mt-3"><M n={e.later} /> {cur} {t('laterp')}</p>}
      </>}
      {e.debts > 0 && <p className="soft mt-3"><M n={e.debts} /> {cur} {t('debtp')}</p>}
    </section>
  )
}

/** Expenses ranked, each beside the same days last month. */
export function TopExpenses() {
  const { d, t, now, go, catName } = useApp()
  const all = g.ranking(d, 'mon', now, now)
  const rows = all.slice(0, 5)
  if (!rows.length) return null
  const max = Math.max(1, ...rows.map(r => Math.max(r.v, r.before ?? 0))), known = rows[0].before != null
  return (
    <section>
      <h2>{t('top')}</h2>
      <p className="soft mt-1">{t(known ? 'topp' : 'topn')}</p>
      {known && <div className="key now mt-1"><span><i />{t('thisp')}</span><span><i />{t('lastp')}</span></div>}
      {rows.map(r => {
        const x = r.before == null ? 0 : r.v - r.before
        return (
          <button className="cat" key={r.cat} onClick={() => go('trx', { type: 'debit', cat: r.cat })}>
            <span className="row"><span className="break-words">{catName(r.cat)} <span className="soft">{Math.round(r.share * 100)}%</span></span><M n={r.v} /></span>
            <Meter v={r.v / max} />
            {known && <><span className="prev"><Meter v={r.before! / max} /></span>
              <span className="soft">{!x ? t('same1') : <span className={x > 0 ? 'out' : 'in'}><M n={Math.abs(x)} /> {t(x > 0 ? 'more' : 'less')}</span>}</span></>}
          </button>
        )
      })}
    </section>
  )
}

const TIP: Record<g.Tip['k'], [Key | null, Key]> = {
  missing: ['missing', 't_missing'], over: [null, 't_over'], back: [null, 't_back'], small: ['smallt', 't_small'], late: ['latet', 't_late'], nobudget: ['budget', 't_nobudget'],
}

export function Plan() {
  const { d, t, L, now, cur, go, open, catName } = useApp()
  const goal = d.meta?.goal ?? 0, net = g.explain(d, 'mon', now, now).net
  const tips = g.tips(d, now)
  return (
    <>
      <section className="mt-3!">
        <button className="link" onClick={() => go('home')}>{L ? '→' : '←'} {t('back')}</button>
        <p className="soft">{t('goal')}</p>
        {goal ? <>
          <p className="big"><M n={goal} /><small>{cur}</small></p>
          <div className="mt-4"><Meter v={net / goal} /></div>
          <p className="soft">{net >= goal ? t('goalok') : <><M n={goal - net} /> {t('goalgap')}</>}</p>
        </> : null}
        <button className={goal ? 'mt-3' : 'main mt-2'} onClick={() => open('/plan/goal')}>{t(goal ? 'chgoal' : 'setgoal')}</button>
      </section>
      <div className="two">
        <div>
          <Why per="mon" at={now} />
          <section>
            <h2>{t('steps')}</h2>
            {tips.length ? <ul>{tips.map(x => (
              <li key={x.k + x.cat}><div className="row">
                <span className="break-words">{x.cat ? catName(x.cat) : t(TIP[x.k][0]!)}<span className="soft">{t(TIP[x.k][1]).replace('{n}', String(g.smallOf(d) / 100))}</span></span>
                {x.v > 0 && <M n={x.v} />}
              </div></li>
            ))}</ul> : <p className="soft mt-2">{t('nosteps')}</p>}
          </section>
        </div>
        <Ai />
      </div>
    </>
  )
}

const OK = 'my-money-ai-ok'
function Ai() {
  const { d, t, L, now, cur, who, catName, advice, setAdvice, plan } = useApp()
  const [ok, setOk] = useState(() => { try { return localStorage.getItem(OK) === who?.uid } catch { return false } })
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<Key | null>(null)
  const data = g.aiSummary(d, now, catName)
  const stop: Key | null = plan.k === 'ended' ? 'readonly' : !who ? 'ailocal' : !appCheckSiteKey ? 'aiset' : !data.months.length ? 'ainone' : null
  const run = async () => {
    if (!navigator.onLine) return setErr('aioff')
    setBusy(true); setErr(null)
    try { setAdvice(await (await import('./ai')).analyze(data, q.trim(), L)) } catch (e) { console.error(e); setErr('aierr') } finally { setBusy(false) }
  }
  const agree = (v: boolean) => { setOk(v); try { v ? localStorage.setItem(OK, who!.uid) : localStorage.removeItem(OK) } catch { /* asked again next time */ } }
  return (
    <section>
      <h2>{t('ai')}</h2>
      <p className="mt-2">{t('aip')}</p>
      {stop ? <p className="soft mt-3">{t(stop)}</p> : <div className="mt-3 grid gap-3">
        <p className="soft">{t('aisend')}</p>
        <p className="soft">{t('aiterms')}</p>
        <details className="mt-0!"><summary>{t('aiview')}</summary><pre className="overflow-x-auto rounded-xl bg-panel p-3 text-[13px]" dir="ltr">{JSON.stringify(data, null, 1)}</pre></details>
        <label className="flex! min-h-11 items-center gap-2.5!"><input type="checkbox" className="min-h-0! size-[22px] flex-none accent-rose" checked={ok} onChange={e => agree(e.target.checked)} />{t('aiok')}</label>
        <label>{t('aiask')}<input value={q} maxLength={200} placeholder={t('aieg')} className="bg-panel" onChange={e => setQ(e.target.value)} /></label>
        <button className="main disabled:opacity-40" disabled={!ok || busy} onClick={run}>{t(busy ? 'aiwait' : 'aigo')}</button>
        <p className="err" role="alert">{err && t(err)}</p>
      </div>}
      {advice && <div aria-live="polite"><Answer a={advice} cur={cur} /></div>}
    </section>
  )
}
function Answer({ a, cur }: { a: Advice; cur: string }) {
  const { t } = useApp()
  return (
    <>
      <p className="text-lg">{a.summary}</p>
      {a.reasons.length > 0 && <><h2 className="mt-6">{t('aicause')}</h2><ul>{a.reasons.map(r => <li key={r}><p className="row">{r}</p></li>)}</ul></>}
      {a.steps.length > 0 && <><h2 className="mt-6">{t('aisteps')}</h2><ul>{a.steps.map(s => (
        <li key={s.title} className="py-3"><b className="font-semibold">{s.title}</b><p>{s.detail}</p>{s.saves > 0 && <p className="in">{t('aisave')} <M n={s.saves * 100} /> {cur} {t('permonth')}</p>}</li>
      ))}</ul></>}
      <p className="soft mt-3">{t('aicare')}</p>
    </>
  )
}
