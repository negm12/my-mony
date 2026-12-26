import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Plan } from './advice'
import type { Advice } from './ai'
import type { Who } from './cloud'
import { AppCtx, lang, useApp, type Ctx, type Modal, type Tab, type Trx } from './ctx'
import { firebaseConfig } from './firebase.config'
import { Dialog, InitFields, ModalBody, readInit } from './forms'
import type { Key } from './i18n'
import { hasLock, unlock } from './lock'
import { Login } from './login'
import { defaultCats, inverse, today, type Period } from './logic'
import { localStore, type Store } from './store'
import { emptyData, type Acc, type Data, type Op } from './types'
import { Debts, Expenses, Home, Own, Reports, Transactions } from './views'

const online = !!firebaseConfig.apiKey
const ICONS = {
  home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  trx: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  reports: 'M5 20V11M12 20V4M19 20v-6',
  debts: 'M4 8h14l-4-4M20 16H6l4 4',
  exp: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4M16 4v4M8 10v4M14 16v4',
}
/** Each page has its own address, so Back, refresh and links work. firebase.json sends every address to this app. */
const PATHS: Record<Tab, string> = { home: '/', trx: '/transactions', reports: '/reports', debts: '/debts', exp: '/expenses', own: '/own', plan: '/plan' }
const tabNow = () => (Object.keys(PATHS) as Tab[]).find(k => PATHS[k] === location.pathname) ?? 'home'

const savedLang = (): 0 | 1 => {
  try { const v = localStorage.getItem('my-money-lang'); if (v) return v === '1' ? 1 : 0 } catch { /* fall through */ }
  return navigator.language.startsWith('ar') ? 1 : 0
}
const Page = ({ children }: { children: ReactNode }) => <main className="grid min-h-dvh max-w-[480px]! content-center gap-4 pb-8!">{children}</main>

export function App() {
  const [L, setLang] = useState(savedLang)
  const [store, setStore] = useState<Store | null>(() => (online ? null : localStore()))
  const [cloud, setCloud] = useState<typeof import('./cloud') | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [who, setWho] = useState<Who | null>(null)
  const [err, setErr] = useState<Key | null>(null)
  const { t } = lang(L)

  useEffect(() => {
    document.documentElement.lang = L ? 'ar' : 'en'
    document.documentElement.dir = L ? 'rtl' : 'ltr'
    document.title = t('title')
    try { localStorage.setItem('my-money-lang', String(L)) } catch { /* not kept */ }
  }, [L])
  useEffect(() => {
    if (!online) return
    let off = () => {}, live = true
    import('./cloud').then(c => {
      if (!live) return
      setCloud(c)
      off = c.onUser(u => { setSignedOut(!u); setWho(c.who()); setStore(u ? c.cloudStore(u.uid) : null) })
    }, () => setErr('loginerr'))
    return () => { live = false; off() }
  }, [])

  if (store && who && cloud) return (
    <Locked key={who.uid} uid={who.uid} L={L} leave={cloud.leave}>
      <Records store={store} L={L} setL={setLang} leave={cloud.leave} who={who} confirmAgain={cloud.confirmAgain} />
    </Locked>
  )
  if (store) return <Records store={store} L={L} setL={setLang} who={null} />
  return (
    <Page>
      {signedOut && cloud ? <Login cloud={cloud} L={L} setL={setLang} onDone={() => setWho(cloud.who())} /> : !err && <p className="soft">{t('loading')}</p>}
      <p className="err" role="alert">{err && t(err)}</p>
    </Page>
  )
}

/** Covers the app until the device confirms its owner, when the lock is on. */
function Locked({ uid, L, leave, children }: { uid: string; L: 0 | 1; leave: () => Promise<void>; children: ReactNode }) {
  const { t } = lang(L)
  const [shut, setShut] = useState(() => hasLock(uid))
  const [opened, setOpened] = useState(!shut)
  const [msg, setMsg] = useState<Key | null>(null)
  useEffect(() => {
    let away = 0
    const f = () => {
      if (document.hidden) away = Date.now()
      else if (away && Date.now() - away > 60_000 && hasLock(uid)) setShut(true)
    }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [uid])
  const open = async () => {
    setMsg(null)
    if (await unlock(uid).catch(() => false)) { setShut(false); setOpened(true) } else setMsg('lockerr')
  }
  return (
    <>
      {shut && <Page>
        <h1 className="font-num text-5xl leading-tight font-semibold">{t('locked')}</h1>
        <button className="main" onClick={open}>{t('unlock')}</button>
        <p className="err" role="alert">{msg && t(msg)}</p>
        <button className="link justify-self-start" onClick={() => leave().catch(() => setMsg('unsynced'))}>{t('logout')}</button>
      </Page>}
      {/* Kept while covered, so a half-typed form is still there after unlocking. */}
      {opened && <div className={shut ? 'hidden' : 'contents'}>{children}</div>}
    </>
  )
}

function Records({ store, L, setL, leave, who, confirmAgain }: { store: Store; L: 0 | 1; setL: (l: 0 | 1) => void } & Pick<Ctx, 'leave' | 'who' | 'confirmAgain'>) {
  const [advice, setAdvice] = useState<Advice | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const [net, setNet] = useState(navigator.onLine)
  const [now, setNow] = useState(today)
  const [tab, setTab] = useState<Tab>(tabNow)
  const [per, setPer] = useState<Period>('mon')
  const [trx, setTrx] = useState<Trx>({ year: today().slice(0, 4), month: null, kind: 'all', q: '' })
  const [modal, open] = useState<Modal | null>(null)
  const [toast, setToast] = useState<{ msg: Key; undo?: Op[] } | null>(null)
  const timer = useRef(0)
  const { t } = lang(L)

  useEffect(() => store.subscribe(setData, () => setFailed(true)), [store])
  useEffect(() => {
    const tick = () => { setNet(navigator.onLine); setNow(today()) }
    const id = setInterval(tick, 60_000)
    for (const e of ['online', 'offline', 'focus']) addEventListener(e, tick)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); for (const e of ['online', 'offline', 'focus']) removeEventListener(e, tick); document.removeEventListener('visibilitychange', tick) }
  }, [])

  useEffect(() => {
    const back = () => { setTab(tabNow()); open(null); setToast(null); setTrx({ year: today().slice(0, 4), month: null, kind: 'all', q: '' }) }
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [])
  // Firestore retries without an error when its database is missing, so say something after a while.
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (data || !net) return
    const id = setTimeout(() => setSlow(true), 12_000)
    return () => clearTimeout(id)
  }, [data, net])

  const show = useCallback((x: { msg: Key; undo?: Op[] }) => {
    setToast(x); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), 6000)
  }, [])
  const save = (ops: Op[], msg: Key = 'saved') => {
    show({ msg, undo: msg === 'restored' ? undefined : inverse(data ?? emptyData(), ops) })
    store.apply(ops).catch(e => { console.error(e); show({ msg: 'saveerr' }) })
  }
  const go = (n: Tab, f: Partial<Trx> = {}) => {
    if (location.pathname !== PATHS[n]) history.pushState(null, '', PATHS[n])
    setTab(n); setToast(null); setTrx({ year: now.slice(0, 4), month: null, kind: 'all', q: '', ...f }); scrollTo(0, 0)
  }
  const ctx: Ctx = { d: data ?? emptyData(), L, setL, now, save, open, go, leave, who, confirmAgain, advice, setAdvice }

  const out = leave && <button className="justify-self-start" onClick={() => leave().catch(() => location.reload())}>{t('logout')}</button>
  if (failed) return <Page><p role="alert">{t('loaderr')}</p>{out}</Page>
  if (!data) return <Page><p className="soft">{t(net ? 'loading' : 'waitnet')}</p>{net && slow && <><p role="alert">{t('slow')}</p>{out}</>}</Page>
  if (!data.meta) return <AppCtx value={ctx}><Welcome start={ops => store.apply(ops).catch(() => setFailed(true))} /></AppCtx>
  return (
    <AppCtx value={ctx}>
      <header className="top"><div className="row">
        <div><h1 className="break-words">{who?.name ? `${t('hello')}${L ? '،' : ','} ${who.name}` : t('title')}</h1><p className="soft">{t(!online ? 'local' : net ? 'synced' : 'offline')}</p></div>
        <button className="icon flex-none" aria-label={t('settings')} onClick={() => open({ k: 'settings' })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>
        </button>
      </div></header>
      <main>
        {tab === 'home' && <Home openReport={p => { setPer(p); go('reports') }} />}
        {tab === 'trx' && <Transactions f={trx} setF={setTrx} />}
        {tab === 'reports' && <Reports per={per} setPer={setPer} />}
        {tab === 'debts' && <Debts />}
        {tab === 'exp' && <Expenses />}
        {tab === 'own' && <Own />}
        {tab === 'plan' && <Plan />}
      </main>
      <nav><div>
        {(Object.keys(ICONS) as (keyof typeof ICONS)[]).map(k => (
          <button key={k} aria-current={tab === k || ((tab === 'own' || tab === 'plan') && k === 'home') ? 'page' : undefined} onClick={() => go(k)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[k]} /></svg>{t(k)}
          </button>
        ))}
        <button className="plus" aria-label={t('add')} onClick={() => open({ k: 'tx' })}><svg viewBox="0 0 24 24" aria-hidden="true" className="size-[30px]! stroke-[2.4]!"><path d="M12 5v14M5 12h14" /></svg></button>
      </div></nav>
      {modal && <Dialog onClose={() => open(null)}><ModalBody m={modal} /></Dialog>}
      {toast && <div className="toast" role="status"><span>{t(toast.msg)}</span>{toast.undo
        ? <button onClick={() => { store.apply(toast.undo!).catch(() => show({ msg: 'saveerr' })); setToast(null) }}>{t('undo')}</button>
        : <button onClick={() => setToast(null)}>{t('close')}</button>}</div>}
    </AppCtx>
  )
}

function Welcome({ start }: { start: (ops: Op[]) => void }) {
  const { t, L, setL } = useApp()
  const [v, setV] = useState<Record<Acc, string>>({ cash: '', bank: '', wallet: '' })
  const [bad, setBad] = useState(false)
  return (
    <Page>
      <form noValidate className="grid gap-4" onSubmit={e => {
        e.preventDefault()
        const init = readInit(v)
        if (!init) return setBad(true)
        start([...defaultCats().map(c => ({ c: 'cats', id: c.id, v: c }) as Op), { c: 'meta', id: 'meta', v: { id: 'meta', init } }])
      }}>
        <h1 className="font-num text-4xl leading-tight font-semibold">{t('welcome')}</h1>
        <p className="soft">{t('setp')}</p>
        <InitFields v={v} on={setV} />
        <p className="err" role="alert">{bad && t('badnum')}</p>
        <button className="main">{t('start')}</button>
        <button type="button" className="link justify-self-start" onClick={() => setL(L ? 0 : 1)}>{L ? 'English' : 'عربي'}</button>
      </form>
    </Page>
  )
}
