import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, Outlet, Route, RouterProvider, Routes, ScrollRestoration, createBrowserRouter, useLocation, useNavigate, useSearchParams, type Location } from 'react-router'
import { Plan } from './advice'
import type { Advice } from './ai'
import type { Who } from './cloud'
import { AppCtx, lang, useApp, type Ctx } from './ctx'
import { firebaseConfig } from './firebase.config'
import { CurrencySelect, Dialog, InitFields, modalAt, readInit } from './forms'
import type { Key } from './i18n'
import { hasLock, unlock } from './lock'
import { Login, type Mode } from './login'
import { defaultCats, guestOps, inverse, today } from './logic'
import { clearGuestData, endGuest, guestData, isGuest, localStore, startGuest, type Store } from './store'
import { emptyData, type Acc, type Data, type Op } from './types'
import { guessCurrency, planOf } from './money'
import { PlanBar, Plans } from './plans'
import { PATHS, safeNext, toSearch, type Tab } from './url'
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


// ---------- Session: who is signed in ----------

interface Session { L: 0 | 1; setL: (l: 0 | 1) => void; cloud: typeof import('./cloud') | null; ready: boolean; who: Who | null; store: Store | null; refresh: () => void; beGuest: () => void; err: Key | null }
const SessionCtx = createContext<Session>(null!)

export function App() {
  const [L, setL] = useState(savedLang)
  const [cloud, setCloud] = useState<Session['cloud']>(null)
  const [user, setUser] = useState<{ ready: boolean; who: Who | null; store: Store | null }>(() => (online && !isGuest() ? { ready: false, who: null, store: null } : { ready: true, who: null, store: localStore() }))
  const [err, setErr] = useState<Key | null>(null)
  useEffect(() => {
    document.documentElement.lang = L ? 'ar' : 'en'
    document.documentElement.dir = L ? 'rtl' : 'ltr'
    try { localStorage.setItem('my-money-lang', String(L)) } catch { /* not kept */ }
  }, [L])
  useEffect(() => {
    if (!online) return
    let off = () => {}, live = true
    import('./cloud').then(c => {
      if (!live) return
      setCloud(c)
      off = c.onUser(u => {
        if (u) { endGuest(); setUser({ ready: true, who: c.who(), store: c.cloudStore(u.uid) }) }
        else if (!isGuest()) setUser({ ready: true, who: null, store: null })
      })
    }, () => setErr('loginerr'))
    return () => { live = false; off() }
  }, [])
  // The name is saved just after the account is created, so it is read again then.
  const refresh = () => setUser(u => (u.who && cloud ? { ...u, who: cloud.who() } : u))
  const beGuest = () => { startGuest(); setUser({ ready: true, who: null, store: localStore() }) }
  return <SessionCtx value={{ L, setL, cloud, err, refresh, beGuest, ...user }}><RouterProvider router={router} /></SessionCtx>
}

// ---------- Guards ----------

const here = (l: { pathname: string; search: string }) => (l.pathname === '/' && !l.search ? '' : `?next=${encodeURIComponent(l.pathname + l.search)}`)
const Loading = () => { const { L, err } = use(SessionCtx); const { t } = lang(L); return <Page>{err ? <p role="alert">{t(err)}</p> : <p className="soft">{t('loading')}</p>}</Page> }

/** Sign-in pages are for people who are signed out, and for guests who want an account. */
function GuestOnly({ mode }: { mode: Mode }) {
  const s = use(SessionCtx)
  const next = useSearchParams()[0].get('next')
  const { t } = lang(s.L)
  useEffect(() => { document.title = `${t(mode === 'reset' ? 'forgot' : mode === 'code' ? 'enterc' : mode)} · ${t('title')}` }, [mode, s.L])
  if (online && (!s.ready || !s.cloud)) return <Loading />
  if (s.who || !online) return <Navigate to={safeNext(next)} replace />
  // Guest records belong to the address they were made on, so those people stay.
  const main = s.cloud!.mainAddress()
  if (main && !guestData()) { location.replace(main); return <Loading /> }
  // Guard: the code page is only for a sign-in that is waiting for a code.
  if (mode === 'code' && !s.cloud!.codeNeeded()) return <Navigate to={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`} replace />
  return <Page><Login key={mode} mode={mode} cloud={s.cloud!} L={s.L} setL={s.setL} onDone={s.refresh} beGuest={s.beGuest} /></Page>
}

/** Everything else needs a signed-in person or a guest, and remembers the address they wanted. */
function RequireAuth() {
  const s = use(SessionCtx), loc = useLocation()
  if (!s.ready) return <Loading />
  if (!s.store) return <Navigate to={`/login${here(loc)}`} replace />
  const app = <Records key={s.who?.uid ?? 'local'} store={s.store}><Outlet /></Records>
  return s.who && s.cloud ? <Locked key={s.who.uid} uid={s.who.uid} L={s.L} leave={s.cloud.leave}>{app}</Locked> : app
}

/** The app opens only after the starting balance is entered. */
function RequireSetup() {
  const { d } = useApp(), loc = useLocation()
  return d.meta ? <Outlet /> : <Navigate to={`/welcome${here(loc)}`} replace />
}

/** Covers the app until the device confirms its owner, when the lock is on. */
function Locked({ uid, L, leave, children }: { uid: string; L: 0 | 1; leave: () => Promise<void>; children: ReactNode }) {
  const { t } = lang(L)
  const [shut, setShut] = useState(() => hasLock(uid))
  const [opened, setOpened] = useState(!shut)
  const [msg, setMsg] = useState<Key | null>(null)
  const busy = useRef(false), left = useRef(0)
  // auto: the app asked by itself. If the phone refuses or it is cancelled, the button is still there, so no error.
  const open = useCallback(async (auto = false) => {
    if (busy.current) return
    busy.current = true
    setMsg(null)
    // Browsers refuse the check until the page has focus, which can come just after it appears.
    if (auto && !document.hasFocus()) await new Promise(r => { addEventListener('focus', r, { once: true }); setTimeout(r, 1000) })
    const ok = await unlock(uid).catch(() => false)
    busy.current = false
    // The phone's own prompt can hide the page; that is not leaving the app.
    if (ok) { left.current = 0; setShut(false); setOpened(true) } else if (!auto) setMsg('lockerr')
  }, [uid])
  // Ask for the fingerprint as soon as the lock screen shows.
  useEffect(() => { if (shut && !document.hidden) void open(true) }, [shut, open])
  useEffect(() => {
    const f = () => {
      const away = left.current
      if (document.hidden) { left.current = Date.now(); return }
      left.current = 0
      // A few seconds are allowed, so a passing notification does not lock the app.
      if (away && Date.now() - away > 5_000 && hasLock(uid)) { setShut(true); void open(true) }
      else if (!away && shut) void open(true) // started in the background
    }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [uid, open, shut])
  return (
    <>
      {shut && <Page>
        <h1 className="font-num text-5xl leading-tight font-semibold">{t('locked')}</h1>
        <button className="main" onClick={() => void open()}>{t('unlock')}</button>
        <p className="err" role="alert">{msg && t(msg)}</p>
        <button className="link justify-self-start" onClick={() => leave().catch(() => setMsg('unsynced'))}>{t('logout')}</button>
      </Page>}
      {/* Kept while covered, so a half-typed form is still there after unlocking. */}
      {opened && <div className={shut ? 'hidden' : 'contents'}>{children}</div>}
    </>
  )
}

// ---------- Records: the data every screen uses ----------

interface Toast { msg: Key; undo?: Op[] }
const Start = createContext<{ adopt: () => void; start: (ops: Op[]) => void; net: boolean; toast: Toast | null; hide: () => void; undo: () => void }>(null!)
type OverState = { bg?: Location } | null

function Records({ store, children }: { store: Store; children: ReactNode }) {
  const { L, setL, who, cloud, refresh } = use(SessionCtx)
  const leave = cloud?.leave
  const [advice, setAdvice] = useState<Advice | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const [net, setNet] = useState(navigator.onLine)
  const [now, setNow] = useState(today)
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef(0)
  const navigate = useNavigate(), loc = useLocation()
  const { t } = lang(L)

  useEffect(() => store.subscribe(setData, () => setFailed(true)), [store])
  useEffect(() => {
    const tick = () => { setNet(navigator.onLine); setNow(today()) }
    const id = setInterval(tick, 60_000)
    for (const e of ['online', 'offline', 'focus']) addEventListener(e, tick)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); for (const e of ['online', 'offline', 'focus']) removeEventListener(e, tick); document.removeEventListener('visibilitychange', tick) }
  }, [])
  // Firestore retries without an error when its database is missing, so say something after a while.
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (data || !net) return
    const id = setTimeout(() => setSlow(true), 12_000)
    return () => clearTimeout(id)
  }, [data, net])

  const show = useCallback((x: Toast) => {
    setToast(x); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), 6000)
  }, [])
  // Checked again on every render and every minute, so it changes without a reload.
  const plan = planOf(data?.access ?? null, Date.now())
  const save = (ops: Op[], msg: Key = 'saved') => {
    if (plan.k === 'ended') return show({ msg: 'readonly' })
    show({ msg, undo: msg === 'restored' ? undefined : inverse(data ?? emptyData(), ops) })
    store.apply(ops).catch(e => { console.error(e); show({ msg: 'saveerr' }) })
  }
  // Records are cleared from this browser only after the account has them.
  const adopt = () => {
    const old = guestData()
    if (plan.k === 'ended') return show({ msg: 'readonly' })
    if (old) store.apply(guestOps(old, data ?? emptyData())).then(clearGuestData, e => { console.error(e); show({ msg: 'saveerr' }) })
  }
  const go: Ctx['go'] = (tab, query = {}, replace = false) => {
    setToast(null)
    const same = loc.pathname === PATHS[tab]
    navigate({ pathname: PATHS[tab], search: toSearch(query) }, { replace, preventScrollReset: same, flushSync: true })
  }
  // A form keeps the screen it was opened from in the history entry, so closing it is a step back.
  const open: Ctx['open'] = path => {
    const bg = (loc.state as OverState)?.bg
    if (path) navigate(path, { state: { bg: bg ?? loc }, preventScrollReset: true })
    else if (bg) navigate(-1)
    else navigate(modalAt(loc.pathname, loc.search, data ?? emptyData(), !!who)?.parent ?? '/', { replace: true })
  }

  const out = leave && <button className="justify-self-start" onClick={() => leave().catch(() => location.reload())}>{t('logout')}</button>
  if (failed) return <Page><p role="alert">{t('loaderr')}</p>{out}</Page>
  if (!data) return <Page><p className="soft">{t(net ? 'loading' : 'waitnet')}</p>{net && slow && <><p role="alert">{t('slow')}</p>{out}</>}</Page>
  return (
    <AppCtx value={{ d: data, L, setL, now, plan, save, open, go, leave, who, cloud, refresh, adopt, advice, setAdvice }}>
      <Start value={{
        adopt, net, toast, hide: () => setToast(null),
        undo: () => { if (toast?.undo) store.apply(toast.undo).catch(() => show({ msg: 'saveerr' })); setToast(null) },
        start: ops => { store.apply(ops).catch(() => setFailed(true)) },
      }}>{children}</Start>
    </AppCtx>
  )
}

// ---------- Screens ----------

function Shell() {
  const { d, t, L, who, open, plan } = useApp()
  const { net, toast, hide, undo } = use(Start)
  const loc = useLocation()
  const modal = modalAt(loc.pathname, loc.search, d, !!who)
  const bg = (loc.state as OverState)?.bg
  // Behind a form: the screen it was opened from, or its usual screen when the address was opened directly.
  const screen = modal ? bg ?? { ...loc, pathname: modal.parent, search: '' } : loc
  const tab = (Object.keys(PATHS) as Tab[]).find(k => PATHS[k] === (screen.pathname.replace(/\/+$/, '') || '/'))
  useEffect(() => { document.title = tab && tab !== 'home' ? `${t(tab === 'trx' ? 'trxs' : tab)} · ${t('title')}` : t('title') }, [tab, L])
  return (
    <>
      <header className="top"><div className="row">
        <div><h1 className="break-words">{who?.name ? `${t('hello')}${L ? '،' : ','} ${who.name}` : t('title')}</h1><p className="soft">{t(!online ? 'local' : !who ? 'guestn' : net ? 'synced' : 'offline')}</p></div>
        <button className="icon flex-none" aria-label={t('settings')} onClick={() => open('/settings')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>
        </button>
      </div></header>
      {tab !== 'plans' && <PlanBar />}
      <main>
        <Routes location={screen}>
          <Route path={PATHS.home} element={<Home />} />
          <Route path={PATHS.trx} element={<Transactions />} />
          <Route path={PATHS.reports} element={<Reports />} />
          <Route path={PATHS.debts} element={<Debts />} />
          <Route path={PATHS.exp} element={<Expenses />} />
          <Route path={PATHS.own} element={<Own />} />
          <Route path={PATHS.plan} element={<Plan />} />
          <Route path={PATHS.plans} element={<Plans />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <nav><div>
        {(Object.keys(ICONS) as (keyof typeof ICONS)[]).map(k => (
          <Link key={k} to={PATHS[k]} onClick={hide} aria-current={tab === k || ((tab === 'own' || tab === 'plan' || tab === 'plans') && k === 'home') ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[k]} /></svg>{t(k)}
          </Link>
        ))}
        <button className="plus" aria-label={t('add')} onClick={() => open('/transactions/new')}><svg viewBox="0 0 24 24" aria-hidden="true" className="size-[30px]! stroke-[2.4]!"><path d="M12 5v14M5 12h14" /></svg></button>
      </div></nav>
      {/* Guard: an address for a record that does not exist goes to its list. */}
      {/* Guard: without a plan, forms that change records lead to the plans. */}
      {modal && (plan.k === 'ended' && !loc.pathname.startsWith('/settings') ? <Navigate to="/plans" replace /> : modal.body ? <Dialog key={loc.pathname} onClose={() => open(null)}>{modal.body}</Dialog> : !bg && <Navigate to={modal.parent} replace />)}
      {toast && <div className="toast" role="status"><span>{t(toast.msg)}</span>{toast.undo ? <button onClick={undo}>{t('undo')}</button> : <button onClick={hide}>{t('close')}</button>}</div>}
    </>
  )
}

function NotFound() {
  const { t } = useApp()
  return <section><h2>{t('nf')}</h2><p className="soft my-3">{t('nfp')}</p><Link className="inline-block rounded-xl bg-rose px-4 py-2.5 font-semibold text-[#2b0c17]" to="/">{t('tohome')}</Link></section>
}

/** Guard: only for people who have not entered a starting balance yet. */
function Welcome() {
  const { t, L, setL, d } = useApp()
  const { start, adopt } = use(Start)
  const { who } = useApp()
  const [old] = useState(() => !!who && !!guestData())
  const next = useSearchParams()[0].get('next')
  const [v, setV] = useState<Record<Acc, string>>({ cash: '', bank: '', wallet: '' })
  const [bad, setBad] = useState(false)
  const [cur, setCur] = useState<string>(() => guessCurrency())
  if (d.meta) return <Navigate to={safeNext(next)} replace />
  return (
    <Page>
      {old && <section className="mt-0! rounded-2xl bg-panel p-4"><h2>{t('gmove')}</h2><p className="soft mt-1 mb-3">{t('gmovep')}</p><button className="main" onClick={adopt}>{t('gyes')}</button></section>}
      <form noValidate className="grid gap-4" onSubmit={e => {
        e.preventDefault()
        const init = readInit(v)
        if (!init) return setBad(true)
        start([...defaultCats().map(c => ({ c: 'cats', id: c.id, v: c }) as Op), { c: 'meta', id: 'meta', v: { id: 'meta', init, cur } }])
      }}>
        <h1 className="font-num text-4xl leading-tight font-semibold">{t('welcome')}</h1>
        <p className="soft">{t('setp')}</p>
        <CurrencySelect v={cur} on={setCur} />
        <InitFields v={v} on={setV} code={cur} />
        <p className="err" role="alert">{bad && t('badnum')}</p>
        <button className="main">{t('start')}</button>
        <button type="button" className="link justify-self-start" onClick={() => setL(L ? 0 : 1)}>{L ? 'English' : 'عربي'}</button>
      </form>
    </Page>
  )
}

// ---------- Addresses ----------

const Root = () => <><Outlet /><ScrollRestoration getKey={l => (l.state as OverState)?.bg?.key ?? l.key} /></>
const router = createBrowserRouter([{
  element: <Root />,
  children: [
    { path: '/login', element: <GuestOnly mode="signin" /> },
    { path: '/signup', element: <GuestOnly mode="signup" /> },
    { path: '/verify', element: <GuestOnly mode="code" /> },
    { path: '/forgot', element: <GuestOnly mode="reset" /> },
    { element: <RequireAuth />, children: [
      { path: '/welcome', element: <Welcome /> },
      { element: <RequireSetup />, children: [{ path: '*', element: <Shell /> }] },
    ] },
  ],
}])
