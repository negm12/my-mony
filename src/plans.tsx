import { useState } from 'react'
import { Link } from 'react-router'
import { useApp } from './ctx'
import { iso } from './logic'
import { currency, prices, yearlySaves } from './money'
import type { Key } from './i18n'

/** Turned on when a payment company is connected. */
const PAYMENTS_OPEN = false

export const usePlanText = () => {
  const { plan, t, fd } = useApp()
  if (plan.k === 'open') return ''
  const day = fd(iso(new Date(plan.until)), { day: 'numeric', month: 'long', year: 'numeric' })
  if (plan.k === 'paid') return plan.days > 3650 ? t('p_forever') : t('p_paid').replace('{d}', day)
  return t(plan.k === 'trial' ? 'p_trial' : 'p_ended').replace('{n}', plan.k === 'trial' ? String(plan.days) : '').replace('{d}', day)
}

/** Shown on every screen in the last two weeks, and while read only. */
export function PlanBar() {
  const { plan, t } = useApp()
  const text = usePlanText()
  if (plan.k === 'open' || (plan.k !== 'ended' && plan.days > 14)) return null
  return (
    <div className={`mx-auto mt-3 flex max-w-[1080px] items-center justify-between gap-3 px-[max(16px,4vw)]`}>
      <p className={plan.k === 'ended' ? 'out' : 'soft'}>{text}</p>
      <Link className="flex-none rounded-xl bg-rose px-4 py-2.5 font-semibold text-[#2b0c17]" to="/plans">{t('p_see')}</Link>
    </div>
  )
}

/** /plans */
export function Plans() {
  const { d, t, L, plan, who, go } = useApp()
  const [pick, setPick] = useState<'monthly' | 'yearly'>('yearly')
  const text = usePlanText()
  const p = prices(currency(d.meta?.cur))
  const unit = p.cur === 'EGP' ? (L ? 'ج.م' : 'EGP') : (L ? 'دولار' : 'USD')
  const options: ['monthly' | 'yearly', Key, Key][] = [['monthly', 'p_month', 'p_permonth'], ['yearly', 'p_year', 'p_peryear']]
  return (
    <section className="mt-3! max-w-[640px]">
      <button className="link" onClick={() => go('home')}>{L ? '→' : '←'} {t('back')}</button>
      <h2 className="text-3xl!">{t('plans')}</h2>
      {text && <p className={`mt-2 ${plan.k === 'ended' ? 'out' : ''}`}>{text}</p>}
      {!who && plan.k !== 'open' ? <>
        <p className="my-4">{t('p_guest')}</p>
        <Link className="inline-block rounded-xl bg-rose px-4 py-2.5 font-semibold text-[#2b0c17]" to="/signup">{t('signup')}</Link>
      </> : null}
      <div className="mt-6 grid gap-3" role="radiogroup" aria-label={t('plans')}>
        {options.map(([k, name, per]) => (
          <button key={k} role="radio" aria-checked={pick === k} onClick={() => setPick(k)} className={`flex items-center justify-between gap-4 border-2 p-4! text-start ${pick === k ? 'border-rose' : 'border-line'}`}>
            <span><b className="text-lg font-semibold">{t(name)}</b>{k === 'yearly' && <span className="in block">{t('p_save').replace('{n}', String(yearlySaves(p)))}</span>}</span>
            <span className="text-end"><span className="num text-3xl font-light" dir="ltr">{p[k]}</span> {unit}<span className="soft block">{t(per)}</span></span>
          </button>
        ))}
      </div>
      <p className="soft mt-4">{t('p_all')}</p>
      {p.cur === 'USD' && <p className="soft mt-2">{t('p_usd')}</p>}
      {!PAYMENTS_OPEN && <p className="mt-5 rounded-xl border border-line p-4" role="note">{t('p_soon')}</p>}
      <p className="soft mt-4">{t('p_read')}</p>
    </section>
  )
}
