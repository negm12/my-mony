import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AppCtx, lang, useApp, type Ctx, type Modal, type Tab, type Trx } from './ctx'
import { firebaseConfig } from './firebase.config'
import { Dialog, InitFields, ModalBody, readInit } from './forms'
import type { Key } from './i18n'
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
      off = c.onUser(u => { setSignedOut(!u); setStore(u ? c.cloudStore(u.uid) : null) })
    }, () => setErr('loginerr'))
    return () => { live = false; off() }
  }, [])

  if (store) return <Records store={store} L={L} setL={setLang} leave={cloud?.leave} />
  return (
    <Page>
      {signedOut && cloud ? <>
        <h1 className="font-num text-5xl leading-tight font-semibold">{t('title')}</h1>
        <p>{t('loginp')}</p>
        <button className="main" onClick={() => { setErr(null); cloud.signIn().catch(() => setErr('loginerr')) }}>{t('login')}</button>
        <button className="link justify-self-start" onClick={() => setLang(L ? 0 : 1)}>{L ? 'English' : 'عربي'}</button>
      </> : !err && <p className="soft">{t('loading')}</p>}
      <p className="err" role="alert">{err && t(err)}</p>
    </Page>
  )
}

function Records({ store, L, setL, leave }: { store: Store; L: 0 | 1; setL: (l: 0 | 1) => void; leave?: () => Promise<void> }) {
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const [net, setNet] = useState(navigator.onLine)
  const [now, setNow] = useState(today)
  const [tab, setTab] = useState<Tab>('home')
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

  const show = useCallback((x: { msg: Key; undo?: Op[] }) => {
    setToast(x); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), 6000)
  }, [])
  const save = (ops: Op[], msg: Key = 'saved') => {
    show({ msg, undo: msg === 'restored' ? undefined : inverse(data ?? emptyData(), ops) })
    store.apply(ops).catch(e => { console.error(e); show({ msg: 'saveerr' }) })
  }
  const go = (n: Tab, f: Partial<Trx> = {}) => {
    setTab(n); setToast(null); setTrx({ year: now.slice(0, 4), month: null, kind: 'all', q: '', ...f }); scrollTo(0, 0)
  }
  const ctx: Ctx = { d: data ?? emptyData(), L, setL, now, save, open, go, leave }

  if (failed) return <Page><p role="alert">{t('loaderr')}</p></Page>
  if (!data) return <Page><p className="soft">{t(net ? 'loading' : 'waitnet')}</p></Page>
  if (!data.meta) return <AppCtx value={ctx}><Welcome start={ops => store.apply(ops).catch(() => setFailed(true))} /></AppCtx>
  return (
    <AppCtx value={ctx}>
      <header className="top"><div className="row">
        <div><h1>{t('title')}</h1><p className="soft">{t(!online ? 'local' : net ? 'synced' : 'offline')}</p></div>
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
      </main>
      <nav><div>
        {(Object.keys(ICONS) as (keyof typeof ICONS)[]).map(k => (
          <button key={k} aria-current={tab === k || (tab === 'own' && k === 'home') ? 'page' : undefined} onClick={() => go(k)}>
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
