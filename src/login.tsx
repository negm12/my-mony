import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { lang } from './ctx'
import { CodeForm } from './twostep'
import type { Key } from './i18n'
import { safeNext } from './url'

type Cloud = typeof import('./cloud')
export type Mode = 'signin' | 'signup' | 'reset' | 'code'
const PATH = { code: '/verify', signin: '/login', signup: '/signup', reset: '/forgot' }

export function Login({ mode, cloud, L, setL, onDone, beGuest }: { mode: Mode; cloud: Cloud; L: 0 | 1; setL: (l: 0 | 1) => void; onDone: () => void; beGuest: () => void }) {
  const { t } = lang(L)
  // next is kept while moving between the sign-in pages.
  const next = useSearchParams()[0].get('next')
  const to = (m: Mode) => ({ pathname: PATH[m], search: next ? `?next=${encodeURIComponent(next)}` : '' })
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [google, setGoogle] = useState(false)
  const [err, setErr] = useState<Key | null>(null)
  const [sent, setSent] = useState(false)
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setErr(null)
    try { await f(); onDone() } catch (e) {
      if (cloud.askCode(e)) return void navigate(to('code'))
      console.error(e); setErr(cloud.authError(e))
    } finally { setBusy(false) }
  }
  // Finishes a Google sign-in that had to leave this page. Quiet, since usually there is none.
  useEffect(() => {
    if (mode === 'signin') cloud.returned().then(r => { if (r) onDone() }, e => { if (cloud.askCode(e)) void navigate(to('code')); else setErr(cloud.authError(e)) })
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const m = email.trim()
    if (mode === 'signup' && !name.trim()) return setErr('badname')
    if (!/^\S+@\S+\.\S+$/.test(m)) return setErr('e_email')
    if (mode === 'signup' && pass.length < 8) return setErr('e_weak')
    if (mode === 'signin' && !pass) return setErr('e_login')
    void run(async () => {
      if (mode === 'reset') { await cloud.resetPassword(m, L); setSent(true) }
      else if (mode === 'signup') await cloud.signUp(name.trim(), m, pass, L)
      else await cloud.signInEmail(m, pass)
    })
  }
  if (mode === 'code') return (
    <>
      <h1 className="font-num text-4xl leading-tight font-semibold">{t('enterc')}</h1>
      <p>{t('entercp')}</p>
      <CodeForm focus L={L} button="verify" error={cloud.authError} submit={async c => { await cloud.finishSignIn(c); onDone() }} />
      <Link className="py-2 text-rose justify-self-start" to={to('signin')}>{t('backin')}</Link>
    </>
  )
  return (
    <>
      <h1 className="font-num text-5xl leading-tight font-semibold">{t('title')}</h1>
      <p>{t('loginp')}</p>
      {mode !== 'reset' && <div className="seg">{(['signin', 'signup'] as const).map(m => <Link key={m} to={to(m)} aria-current={m === mode ? 'page' : undefined}>{t(m)}</Link>)}</div>}
      {err && <p role="alert" className="rounded-xl border border-debit px-4 py-3">{t(err)}</p>}
      <form noValidate className="grid gap-3.5" onSubmit={submit}>
        {mode === 'signup' && <label>{t('yourname')}<input id="name" className="bg-panel" autoComplete="name" maxLength={60} value={name} onChange={e => setName(e.target.value)} /></label>}
        <label>{t('email')}<input id="email" className="bg-panel" type="email" autoComplete="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} /></label>
        {mode !== 'reset' && (
          <div className="flex items-end gap-2">
            <label className="flex-1">{t(mode === 'signup' ? 'pass8' : 'pass')}<input id="password" className="bg-panel" type={shown ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} dir="ltr" value={pass} onChange={e => setPass(e.target.value)} /></label>
            <button type="button" className="min-h-[46px]" aria-pressed={shown} onClick={() => setShown(!shown)}>{t(shown ? 'hidep' : 'showp')}</button>
          </div>
        )}
        {sent && <p role="status">{t('sent')}</p>}
        <button className="main disabled:opacity-40" disabled={busy}>{t(mode === 'reset' ? 'sendlink' : mode)}</button>
      </form>
      {mode === 'reset'
        ? <Link className="py-2 text-rose justify-self-start" to={to('signin')}>{t('backin')}</Link>
        : <>
            {mode === 'signin' && <Link className="py-2 text-rose justify-self-start" to={to('reset')}>{t('forgot')}</Link>}
            <p className="soft text-center">{t('or')}</p>
            <button disabled={busy} onClick={() => { setGoogle(true); void run(cloud.signIn).finally(() => setGoogle(false)) }}>{t(google ? 'wait' : 'login')}</button>
            <button disabled={busy} onClick={() => { beGuest(); void navigate(safeNext(next), { replace: true }) }}>{t('guest')}</button>
            <p className="soft -mt-2 text-center">{t('guestp')}</p>
          </>}
      <button className="link justify-self-start" onClick={() => setL(L ? 0 : 1)}>{L ? 'English' : 'عربي'}</button>
    </>
  )
}
