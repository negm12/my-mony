import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from './ctx'
import type { Key } from './i18n'
import { lang } from './ctx'

type Cloud = typeof import('./cloud')
const digits = (v: string) => v.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace(/\D/g, '').slice(0, 6)

/** A 6-digit code box that sends itself when full. submit throws to show an error. */
export function CodeForm({ L, submit, error, button, focus }: { focus?: boolean; L: 0 | 1; submit: (code: string) => Promise<void>; error: (e: unknown) => Key; button: Key }) {
  const { t } = lang(L)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<Key | null>(null)
  const send = async (c: string) => {
    if (busy) return
    if (c.length < 6) return setErr('e_code')
    setBusy(true); setErr(null)
    try { await submit(c) } catch (e) { console.error(e); setErr(error(e)); setCode('') } finally { setBusy(false) }
  }
  return (
    <form noValidate className="grid gap-3" onSubmit={e => { e.preventDefault(); void send(code) }}>
      <label>{t('code')}<input id="code" className="text-center font-num text-3xl! tracking-[.3em]" inputMode="numeric" autoComplete="one-time-code" dir="ltr" autoFocus={focus} readOnly={busy} value={code}
        onChange={e => { const c = digits(e.target.value); setCode(c); if (c.length === 6 && c !== code) void send(c) }} /></label>
      <p className="err" role="alert">{err && t(err)}</p>
      <button className="main disabled:opacity-40" disabled={busy}>{t(button)}</button>
    </form>
  )
}

type Step = { k: 'wait' } | { k: 'unverified' } | { k: 'confirm' } | { k: 'scan'; key: string; link: string; qr: string; secret: Awaited<ReturnType<Cloud['newSecret']>>['secret'] } | { k: 'done' }

/** /settings/two-step */
export function TwoStep() {
  const { t, L, who, cloud, refresh, open } = useApp()
  const c = cloud!
  const [step, setStep] = useState<Step>({ k: 'wait' })
  const [pass, setPass] = useState('')
  const [err, setErr] = useState<Key | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const begun = useRef(false)
  const prepare = async () => {
    setErr(null); setBusy(true)
    try {
      await c.refreshUser(); refresh()
      const me = c.who()!
      if (me.twoStep) return setStep({ k: 'wait' })
      if (!me.verified) return setStep({ k: 'unverified' })
      const s = await c.newSecret()
      // Drawn here, so the key never leaves this device.
      const qr = await (await import('qrcode')).toDataURL(s.link, { width: 440, margin: 2 })
      setStep({ k: 'scan', qr, ...s })
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'auth/requires-recent-login') return setStep({ k: 'confirm' })
      if (code === 'auth/unverified-email') return setStep({ k: 'unverified' })
      console.error(e); setErr(c.twoStepError(e))
    } finally { setBusy(false) }
  }
  useEffect(() => { if (!begun.current && !who!.twoStep) { begun.current = true; void prepare() } }, [])
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setErr(null)
    try { await f(); return true } catch (e) { console.error(e); setErr(c.twoStepError(e)); return false } finally { setBusy(false) }
  }
  const page = (body: ReactNode) => (
    <>
      <h2>{t('two')}</h2>
      <div className="mt-3 grid gap-4">{body}</div>
      <p className="err mt-2" role="alert">{err && t(err)}</p>
      <button className="mt-2" onClick={() => open(null)}>{t('close')}</button>
    </>
  )
  if (step.k === 'done') return page(<p role="status" className="in">{t('twook')}</p>)
  if (who!.twoStep) return page(<>
    <p>{t('twop')}</p>
    <button disabled={busy} className="justify-self-start text-debit" onClick={() => void run(c.twoStepOff).then(ok => { if (ok) { refresh(); open(null) } })}>{t('twooff')}</button>
  </>)
  if (step.k === 'unverified') return page(<>
    <p>{t('needver')}</p>
    <div className="flex flex-wrap gap-3">
      <button className="main" disabled={busy} onClick={() => void prepare()}>{t('didver')}</button>
      <button disabled={busy} onClick={() => void run(c.confirmAgain)}>{t('resend')}</button>
    </div>
  </>)
  if (step.k === 'confirm') return page(
    <form noValidate className="grid gap-3" onSubmit={e => { e.preventDefault(); void run(() => c.confirmMe(who!.hasPassword ? pass : undefined)).then(ok => { setPass(''); if (ok) void prepare() }) }}>
      <p>{t('again')}</p>
      {who!.hasPassword && <label>{t('pass')}<input id="confirm-password" type="password" autoComplete="current-password" dir="ltr" value={pass} onChange={e => setPass(e.target.value)} /></label>}
      <button className="main" disabled={busy}>{t(who!.hasPassword ? 'cont' : 'login')}</button>
    </form>)
  if (step.k === 'wait') return page(<p className="soft">{busy ? t('loading') : t('twop')}</p>)
  return page(<>
    <p>1. {t('two1')}</p>
    <div>
      <p>2. {t('two2')}</p>
      <img src={step.qr} alt="" width={200} height={200} className="my-3 rounded-xl" />
      <div className="flex flex-wrap gap-3">
        <a href={step.link} className="rounded-xl bg-ground px-4 py-2.5">{t('openapp')}</a>
        <button onClick={() => void navigator.clipboard.writeText(step.key).then(() => setCopied(true), () => {})}>{t(copied ? 'copied' : 'copykey')}</button>
      </div>
      <p dir="ltr" className="mt-3 font-num break-all select-all">{step.key}</p>
      <p className="soft mt-1">{t('keep')}</p>
    </div>
    <div>
      <p className="mb-2">3. {t('two3')}</p>
      <CodeForm L={L} button="turnon" error={c.twoStepError} submit={async code => { await c.twoStepOn(step.secret, code); refresh(); setStep({ k: 'done' }) }} />
    </div>
  </>)
}
