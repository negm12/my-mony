import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useBlocker } from 'react-router'
import { firebaseConfig } from './firebase.config'
import { askGuestLater, guestAsked, guestData } from './store'
import { M, Seg, lang, useApp } from './ctx'
import { CODES, currency } from './money'
import { usePlanText } from './plans'
import type { Key } from './i18n'
import { TwoStep } from './twostep'
import { addLock, hasLock, lockSupported, removeLock } from './lock'
import * as g from './logic'
import type { Acc, Cat, Data, Fixed, Name, Op, Tx, TxType } from './types'

const str = (n?: number) => (n ? String(n / 100) : '')
/** Keeps a built-in two-language name unless the text was changed. */
const keepName = (old: Name | undefined, shown: string, typed: string): Name => (old && shown === typed ? old : typed)

export function Dialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const e = ref.current!; if (!e.open) e.showModal(); return () => e.close() }, [])
  return <dialog ref={ref} onCancel={e => { e.preventDefault(); onClose() }} onClick={e => e.target === e.currentTarget && onClose()}>{children}</dialog>
}

/** submit returns the key of an error to show, or nothing when it saved. */
function Form({ title, submit, del, delLabel = 'del', children }: { title: string; submit: () => Key | void; del?: () => void; delLabel?: Key; children: ReactNode }) {
  const { t, open } = useApp()
  const [err, setErr] = useState<Key | null>(null)
  // Guard: Back, Esc or another link asks first when something was typed. Saving, deleting and Cancel do not.
  const dirty = useRef(false), free = useRef(false)
  const block = useBlocker(useCallback(({ currentLocation: a, nextLocation: b }) => dirty.current && !free.current && a.pathname !== b.pathname, []))
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (dirty.current && !free.current) e.preventDefault() }
    addEventListener('beforeunload', f)
    return () => removeEventListener('beforeunload', f)
  }, [])
  const close = () => { free.current = true; open(null) }
  return (
    <>
      <h2>{title}</h2>
      <form noValidate onChange={() => { dirty.current = true }} onClick={e => { if ((e.target as Element).closest('.chips, .seg')) dirty.current = true }}
        onSubmit={e => { e.preventDefault(); const r = submit(); if (r) setErr(r); else close() }}>
        {children}
        {block.state === 'blocked' ? (
          <div role="alertdialog" aria-label={t('leaveq')} className="rounded-xl border border-rose p-4">
            <b className="font-semibold">{t('leaveq')}</b>
            <p className="soft">{t('leavep')}</p>
            <div className="mt-3 flex gap-3"><button type="button" className="main" autoFocus onClick={() => block.reset()}>{t('stay')}</button><button type="button" onClick={() => block.proceed()}>{t('leaveb')}</button></div>
          </div>
        ) : <>
          <p className="err" role="alert">{err && t(err)}</p>
          <div className="row">
            <button type="button" onClick={close}>{t('cancel')}</button>
            {del && <button type="button" onClick={() => { del(); close() }}>{t(delLabel)}</button>}
            <button className="main flex-1">{t('save')}</button>
          </div>
        </>}
      </form>
    </>
  )
}
function Amount({ v, on, label = 'amount', kind = '', focus }: { v: string; on: (v: string) => void; label?: Key; kind?: string; focus?: boolean }) {
  const { t, cur } = useApp()
  return <label className={`amt ${kind}`}>{t(label)} ({cur})<input inputMode="decimal" autoComplete="off" placeholder="0" dir="ltr" autoFocus={focus} value={v} onChange={e => on(e.target.value)} /></label>
}
function Place({ v, on, label }: { v: Acc; on: (a: Acc) => void; label: Key }) {
  const { t } = useApp()
  return <label>{t(label)}<select value={v} onChange={e => on(e.target.value as Acc)}>{g.ACCS.map(a => <option key={a} value={a}>{t(a)}</option>)}</select></label>
}
function Day({ v, on }: { v: string; on: (d: string) => void }) {
  const { t, now } = useApp()
  return <label>{t('date')}<input type="date" max={now} value={v} onChange={e => on(e.target.value)} /></label>
}
function Text({ v, on, label, max = 40, focus }: { v: string; on: (s: string) => void; label: Key; max?: number; focus?: boolean }) {
  const { t } = useApp()
  return <label>{t(label)}<input value={v} maxLength={max} autoFocus={focus} onChange={e => on(e.target.value)} /></label>
}

function TxForm({ tx = {} }: { tx?: Partial<Tx> }) {
  const { d, t, nm, now, save, catName } = useApp()
  const outs = d.cats.filter(c => !c.off).map(c => c.id)
  const [type, setType] = useState<TxType>(tx.type ?? 'out')
  const [amt, setAmt] = useState(str(tx.amt))
  const [cat, setCat] = useState(tx.cat || outs[0] || 'other')
  const [acc, setAcc] = useState<Acc>(tx.acc ?? 'cash')
  const [to, setTo] = useState<Acc>(tx.to ?? 'cash')
  const [date, setDate] = useState(tx.date ?? now)
  const [note, setNote] = useState(nm(tx.note))
  const base = type === 'out' ? outs : g.INCOME
  const chips = base.includes(cat) ? base : [...base, cat]
  const change = (k: TxType) => {
    setType(k); setCat(k === 'out' ? outs[0] ?? 'other' : 'salary')
    if (!tx.id) setAcc(k === 'out' ? 'cash' : 'bank')
  }
  const submit = () => {
    const a = g.parseMoney(amt)
    if (!(a > 0)) return 'badamt'
    if (type === 'move' && acc === to) return 'same'
    if (!date || date > now) return 'baddate'
    const v: Tx = { id: tx.id ?? g.newId(), at: tx.at ?? Date.now(), date, type, amt: a, cat: type === 'move' ? '' : cat, acc, note: keepName(tx.note, nm(tx.note), note.trim()) }
    if (type === 'move') v.to = to
    if (tx.fid && type === 'out') v.fid = tx.fid
    save([{ c: 'tx', id: v.id, v }])
  }
  return (
    <Form title={t(tx.id ? 'edit' : 'add')} submit={submit} del={tx.id ? () => save([{ c: 'tx', id: tx.id!, v: null }], 'deleted') : undefined}>
      <Seg v={type} items={[['out', t('out')], ['in', t('in')], ['move', t('move')]]} on={change} />
      <Amount v={amt} on={setAmt} kind={type} focus={!tx.amt} />
      {type !== 'move' && <div className="chips">{chips.map(k => <button key={k} type="button" aria-pressed={k === cat} onClick={() => setCat(k)}>{catName(k)}</button>)}</div>}
      <div className="pair">
        <Place label={type === 'in' ? 'into' : 'from'} v={acc} on={setAcc} />
        {type === 'move' && <Place label="to" v={to} on={setTo} />}
        <Day v={date} on={setDate} />
      </div>
      <Text label="note" v={note} on={setNote} max={60} />
    </Form>
  )
}

function DebtTxForm({ tx }: { tx: Tx }) {
  const { d, t, now, save, txName } = useApp()
  const b = d.debts.find(x => x.id === tx.did)!
  const opening = tx.role === 'open'
  const [amt, setAmt] = useState(str(tx.amt))
  const [acc, setAcc] = useState(tx.acc)
  const [date, setDate] = useState(tx.date)
  const submit = () => {
    const a = g.parseMoney(amt)
    if (!(a > 0)) return 'badamt'
    if (opening && a < g.debtPaid(d, b)) return 'lowdebt'
    if (!opening && a > g.debtLeft(d, b) + tx.amt) return 'toomuch'
    if (!date || date > now) return 'baddate'
    save([{ c: 'tx', id: tx.id, v: { ...tx, amt: a, acc, date } }])
  }
  const del = () => {
    const gone = opening ? g.debtTx(d, b.id) : [tx]
    const ops: Op[] = gone.map(x => ({ c: 'tx', id: x.id, v: null }))
    if (opening) ops.push({ c: 'debts', id: b.id, v: null })
    save(ops, 'deleted')
  }
  return (
    <Form title={txName(tx)} submit={submit} del={del} delLabel={opening ? 'deldebt' : 'del'}>
      <Amount v={amt} on={setAmt} kind={tx.nb ? '' : tx.type} />
      <div className="pair">{!tx.nb && <Place label={tx.type === 'in' ? 'into' : 'from'} v={acc} on={setAcc} />}<Day v={date} on={setDate} /></div>
      {opening && <p className="soft">{t('deldn')}</p>}
    </Form>
  )
}

function DebtForm() {
  const { t, now, save } = useApp()
  const [dir, setDir] = useState<'owe' | 'owed'>('owe')
  const [amt, setAmt] = useState('')
  const [who, setWho] = useState('')
  const [due, setDue] = useState('')
  const [acc, setAcc] = useState<Acc>('cash')
  const [moves, setMoves] = useState(true)
  const submit = () => {
    const a = g.parseMoney(amt)
    if (!(a > 0)) return 'badamt'
    if (!who.trim()) return 'badname'
    const id = g.newId(), tid = g.newId()
    const tx: Tx = { id: tid, at: Date.now(), date: now, type: dir === 'owe' ? 'in' : 'out', amt: a, cat: 'debt', acc, did: id, role: 'open' }
    if (!moves) tx.nb = true
    save([{ c: 'debts', id, v: { id, dir, who: who.trim(), due } }, { c: 'tx', id: tid, v: tx }])
  }
  return (
    <Form title={t('adddebt')} submit={submit}>
      <Seg v={dir} items={[['owe', t('owe')], ['owed', t('owed')]]} on={setDir} />
      <Amount v={amt} on={setAmt} focus kind={!moves ? '' : dir === 'owe' ? 'in' : 'out'} />
      <Text label="person" v={who} on={setWho} />
      <div className="pair"><label>{t('due')}<input type="date" value={due} onChange={e => setDue(e.target.value)} /></label>{moves && <Place label={dir === 'owe' ? 'into' : 'from'} v={acc} on={setAcc} />}</div>
      <label className="flex! min-h-11 items-center gap-2.5!"><input type="checkbox" className="min-h-0! size-[22px] flex-none accent-rose" checked={moves} onChange={e => setMoves(e.target.checked)} />{t('moves')}</label>
    </Form>
  )
}

function PayForm({ id }: { id: string }) {
  const { d, t, now, save } = useApp()
  const b = d.debts.find(x => x.id === id)!
  const left = g.debtLeft(d, b)
  const [amt, setAmt] = useState(str(left))
  const [acc, setAcc] = useState<Acc>('cash')
  const [date, setDate] = useState(now)
  const k = b.dir === 'owe' ? 'out' : 'in'
  const submit = () => {
    const a = g.parseMoney(amt)
    if (!(a > 0)) return 'badamt'
    if (a > left) return 'toomuch'
    if (!date || date > now) return 'baddate'
    const tid = g.newId()
    save([{ c: 'tx', id: tid, v: { id: tid, at: Date.now(), date, type: k, amt: a, cat: 'debt', acc, did: b.id, role: 'pay' } }])
  }
  return (
    <Form title={`${t('pay')}: ${b.who}`} submit={submit}>
      <Amount v={amt} on={setAmt} kind={k} />
      <div className="pair"><Place label={k === 'out' ? 'from' : 'into'} v={acc} on={setAcc} /><Day v={date} on={setDate} /></div>
    </Form>
  )
}

function CatForm({ cat }: { cat?: Cat }) {
  const { t, nm, save } = useApp()
  const [name, setName] = useState(nm(cat?.name))
  const [amt, setAmt] = useState(str(cat?.budget))
  const fixed = !cat || cat.id === 'other' || cat.off
  const submit = () => {
    const b = amt.trim() ? g.parseMoney(amt) : 0
    if (!name.trim()) return 'badname'
    if (isNaN(b)) return 'badnum'
    const v: Cat = { ...(cat ?? { id: g.newId(), ord: Date.now() }), name: keepName(cat?.name, nm(cat?.name), name.trim()), budget: b }
    save([{ c: 'cats', id: v.id, v }])
  }
  return (
    <Form title={t(cat ? 'edtype' : 'addtype')} submit={submit} del={fixed ? undefined : () => save([{ c: 'cats', id: cat.id, v: { ...cat, off: true, budget: 0 } }], 'deleted')}>
      <Text label="name" v={name} on={setName} max={30} focus={!cat} />
      <Amount label="budo" v={amt} on={setAmt} />
      {!fixed && <p className="soft">{t('keepn')}</p>}
    </Form>
  )
}

function FixedForm({ fixed }: { fixed?: Fixed }) {
  const { d, t, nm, save, catName } = useApp()
  const ids = [...new Set([...d.cats.filter(c => !c.off).map(c => c.id), ...(fixed ? [fixed.cat] : [])])]
  const [name, setName] = useState(nm(fixed?.name))
  const [amt, setAmt] = useState(str(fixed?.amt))
  const [cat, setCat] = useState(fixed?.cat ?? ids[0])
  const [acc, setAcc] = useState<Acc>(fixed?.acc ?? 'bank')
  const [day, setDay] = useState(String(fixed?.day ?? 1))
  const submit = () => {
    const a = g.parseMoney(amt), n = g.parseMoney(day) / 100
    if (!name.trim()) return 'badname'
    if (!(a > 0)) return 'badamt'
    if (!(Number.isInteger(n) && n >= 1 && n <= 31)) return 'badday'
    const v: Fixed = { id: fixed?.id ?? g.newId(), name: keepName(fixed?.name, nm(fixed?.name), name.trim()), amt: a, cat, acc, day: n }
    save([{ c: 'fixed', id: v.id, v }])
  }
  return (
    <Form title={t(fixed ? 'fixed' : 'addfix')} submit={submit} del={fixed && (() => save([{ c: 'fixed', id: fixed.id, v: null }], 'deleted'))}>
      <Text label="name" v={name} on={setName} focus={!fixed} />
      <Amount v={amt} on={setAmt} kind="out" />
      <div className="pair">
        <label>{t('type')}<select value={cat} onChange={e => setCat(e.target.value)}>{ids.map(k => <option key={k} value={k}>{catName(k)}</option>)}</select></label>
        <Place label="from" v={acc} on={setAcc} />
        <label>{t('dayn')}<input inputMode="numeric" dir="ltr" value={day} onChange={e => setDay(e.target.value)} /></label>
      </div>
    </Form>
  )
}

function AssetForm({ asset }: { asset?: { id: string; name: Name; val: number } }) {
  const { t, nm, save } = useApp()
  const [name, setName] = useState(nm(asset?.name))
  const [val, setVal] = useState(str(asset?.val))
  const submit = () => {
    const a = g.parseMoney(val)
    if (!name.trim()) return 'badname'
    if (!(a > 0)) return 'badamt'
    const v = { id: asset?.id ?? g.newId(), name: keepName(asset?.name, nm(asset?.name), name.trim()), val: a }
    save([{ c: 'assets', id: v.id, v }])
  }
  return (
    <Form title={t(asset ? 'assets' : 'addasset')} submit={submit} del={asset && (() => save([{ c: 'assets', id: asset.id, v: null }], 'deleted'))}>
      <Text label="name" v={name} on={setName} focus={!asset} />
      <Amount label="value" v={val} on={setVal} />
    </Form>
  )
}

function CheckForm() {
  const { d, t, cur, now, save } = useApp()
  const [acc, setAcc] = useState<Acc>('cash')
  const [amt, setAmt] = useState('')
  const want = g.balance(d, acc), have = g.parseMoney(amt), gap = have - want
  const submit = () => {
    if (isNaN(have)) return 'badnum'
    if (!gap) return
    const id = g.newId()
    save([{ c: 'tx', id, v: { id, at: Date.now(), date: now, type: gap < 0 ? 'out' : 'in', amt: Math.abs(gap), cat: gap < 0 ? 'missing' : 'other', acc } }])
  }
  return (
    <Form title={t('check')} submit={submit}>
      <p className="soft">{t('checkp')}</p>
      <Place label="place" v={acc} on={a => { setAcc(a); setAmt('') }} />
      <p>{t('expects')}: <M n={want} /> {cur}</p>
      <Amount label="real" v={amt} on={setAmt} focus />
      <p role="status" className="min-h-12 font-semibold">{!isNaN(gap) && (gap ? <><M n={Math.abs(gap)} /> {cur} {t(gap < 0 ? 'short' : 'extram')}</> : t('match'))}</p>
    </Form>
  )
}

export function InitFields({ v, on, code }: { code?: string; v: Record<Acc, string>; on: (v: Record<Acc, string>) => void }) {
  const { t, L, d } = useApp()
  const { cur } = lang(L, code ?? d.meta?.cur)
  return <>{g.ACCS.map(a => <label key={a}>{t(a)} ({cur})<input inputMode="decimal" placeholder="0" dir="ltr" value={v[a]} onChange={e => on({ ...v, [a]: e.target.value })} /></label>)}</>
}
export function CurrencySelect({ v, on }: { v: string; on: (c: string) => void }) {
  const { t, L } = useApp()
  const names = new Intl.DisplayNames([L ? 'ar' : 'en'], { type: 'currency' })
  return <label>{t('cury')}<select id="currency" value={v} onChange={e => on(e.target.value)}>{CODES.map(c => <option key={c} value={c}>{c} · {names.of(c)}</option>)}</select></label>
}
export const readInit = (v: Record<Acc, string>) => {
  const o = Object.fromEntries(g.ACCS.map(a => [a, v[a].trim() ? g.parseMoney(v[a]) : 0])) as Record<Acc, number>
  return Object.values(o).some(isNaN) ? null : o
}

function Settings() {
  const { d, t, L, setL, save, open, leave, who, plan } = useApp()
  const planText = usePlanText()
  const [init, setInit] = useState(() => Object.fromEntries(g.ACCS.map(a => [a, str(d.meta!.init[a])])) as Record<Acc, string>)
  const [msg, setMsg] = useState<Key | null>(null)
  const [busy, setBusy] = useState(false)
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'my-money', version: 1, data: { ...d, access: null } })], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `my-money-${g.today()}.json` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const restore = async (f?: File) => {
    const ops = f && g.readBackup(await f.text())
    if (!ops) return setMsg('badfile')
    save(ops, 'restored'); open(null)
  }
  return (
    <>
      {who ? <div className="mb-8"><Account /></div> : firebaseConfig.apiKey && <div className="mb-8"><GuestAccount /></div>}
      <h2>{t('lang')}</h2>
      <div className="mt-3 mb-8"><Seg v={L ? 'ar' : 'en'} items={[['en', 'English'], ['ar', 'عربي']]} on={k => setL(k === 'ar' ? 1 : 0)} /></div>
      <div className="mb-8"><CurrencySelect v={currency(d.meta!.cur)} on={cur => save([{ c: 'meta', id: 'meta', v: { ...d.meta!, cur } }])} /><p className="soft mt-1">{t('curp')}</p></div>
      {plan.k !== 'open' && <div className="row mb-8"><div><h2>{t('plans')}</h2><p className="soft mt-1">{planText}</p></div><Link className="flex-none rounded-xl bg-ground px-4 py-2.5" to="/plans">{t('p_see')}</Link></div>}
      <Form title={t('initial')} submit={() => { const v = readInit(init); if (!v) return 'badnum'; save([{ c: 'meta', id: 'meta', v: { ...d.meta!, init: v } }]) }}>
        <p className="soft">{t('initn')}</p>
        <InitFields v={init} on={setInit} />
      </Form>
      <h2 className="mt-8">{t('backup')}</h2>
      <p className="soft my-2">{t('backupp')}</p>
      <div className="row wrap justify-start!">
        <button onClick={download}>{t('export')}</button>
        <label className="relative flex! min-h-11 cursor-pointer items-center rounded-xl bg-ground px-4 text-base! text-white! focus-within:outline-2 focus-within:outline-rose">{t('import')}<input type="file" accept=".json,application/json" className="absolute inset-0 cursor-pointer opacity-0" onChange={e => { void restore(e.target.files?.[0]); e.target.value = '' }} /></label>
      </div>
      {leave && <button className="mt-6" disabled={busy} onClick={() => { setBusy(true); leave().catch(() => { setMsg('unsynced'); setBusy(false) }) }}>{t('logout')}</button>}
      <p className="err mt-2" role="alert">{msg && t(msg)}</p>
    </>
  )
}

/** On Home: invites a guest to make an account, or offers guest records to someone who just signed in. */
export function GuestCard() {
  const { t, who, adopt } = useApp()
  const [show, setShow] = useState(() => !!firebaseConfig.apiKey && !guestAsked() && (!who || !!guestData()))
  if (!show) return null
  const hide = () => { askGuestLater(); setShow(false) }
  return (
    <section className="rounded-2xl bg-panel p-4">
      <h2>{t(who ? 'gmove' : 'gcard')}</h2>
      <p className="soft mt-1">{who ? `${t('gmovep')} ${t('gmove2')}` : t('gcardp')}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        {who ? <button className="main" onClick={() => { adopt(); setShow(false) }}>{t('gadd')}</button> : <Link className={LINK} to="/signup">{t('signup')}</Link>}
        <button className="bg-ground" onClick={hide}>{t('later')}</button>
      </div>
    </section>
  )
}
const LINK = 'rounded-xl bg-rose px-4 py-2.5 font-semibold text-[#2b0c17]'

function GuestAccount() {
  const { t } = useApp()
  return (
    <>
      <h2>{t('account')}</h2>
      <p className="soft mt-2">{t('gcardp')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4"><Link className={LINK} to="/signup">{t('signup')}</Link><Link className="py-2 text-rose" to="/login">{t('signin')}</Link></div>
    </>
  )
}

const ASKED = 'my-money-lock-asked'
/** Offers the fingerprint lock once, on Home, when this device can do it. */
export function LockOffer() {
  const { t, who } = useApp()
  const [show, setShow] = useState(false)
  const [err, setErr] = useState(false)
  useEffect(() => {
    if (!who || hasLock(who.uid)) return
    try { if (localStorage.getItem(ASKED)) return } catch { return }
    void lockSupported().then(setShow)
  }, [who])
  if (!show || !who) return null
  const done = () => { try { localStorage.setItem(ASKED, '1') } catch { /* asks again next time */ } setShow(false) }
  return (
    <section className="rounded-2xl bg-panel p-4">
      <h2>{t('lockask')}</h2>
      <p className="soft mt-1">{t('lockp')}</p>
      <div className="mt-3 flex gap-3">
        <button className="main" onClick={() => addLock(who.uid, who.email || who.name || 'My money').then(done, () => setErr(true))}>{t('lockon')}</button>
        <button className="bg-ground" onClick={done}>{t('later')}</button>
      </div>
      {err && <p className="err mt-2" role="alert">{t('lockerr')}</p>}
    </section>
  )
}

function Account() {
  const { t, who, cloud, open } = useApp()
  const [can, setCan] = useState<boolean | null>(null)
  const [on, setOn] = useState(() => hasLock(who!.uid))
  const [msg, setMsg] = useState<Key | null>(null)
  useEffect(() => { void lockSupported().then(setCan) }, [])
  const flip = async () => {
    setMsg(null)
    if (on) { removeLock(who!.uid); return setOn(false) }
    try { await addLock(who!.uid, who!.email || who!.name || 'My money'); setOn(true) } catch { setMsg('lockerr') }
  }
  return (
    <>
      <h2>{t('account')}</h2>
      <p className="mt-2 break-words">{who!.name}<span className="soft block">{who!.email}</span></p>
      {!who!.verified && who!.email && <div className="row mt-2"><p className="soft">{t('unver')}</p><button className="flex-none" onClick={() => cloud!.confirmAgain().then(() => setMsg('resent'), () => setMsg('e_many'))}>{t('resend')}</button></div>}
      <div className="row mt-5">
        <div><b className="font-semibold">{t('lock')}</b><p className="soft">{t(can === false && !on ? 'lockno' : 'lockp')}</p></div>
        {(can || on) && <button className="flex-none" aria-pressed={on} onClick={flip}>{t(on ? 'lockoff' : 'lockon')}</button>}
      </div>
      <div className="row mt-5">
        <div><b className="font-semibold">{t('two')}</b>{who!.twoStep && <span className="in"> {t('ison')}</span>}<p className="soft">{t('twop')}</p></div>
        <button className="flex-none" onClick={() => open('/settings/two-step')}>{t(who!.twoStep ? 'manage' : 'setupb')}</button>
      </div>
      <p className="err" role="status">{msg && t(msg)}</p>
    </>
  )
}

function GoalForm() {
  const { d, t, save } = useApp()
  const [amt, setAmt] = useState(str(d.meta!.goal))
  const submit = () => {
    const goal = amt.trim() ? g.parseMoney(amt) : 0
    if (isNaN(goal)) return 'badnum'
    save([{ c: 'meta', id: 'meta', v: { ...d.meta!, goal } }])
  }
  return <Form title={t('goal')} submit={submit}><Amount label="goalo" v={amt} on={setAmt} focus /></Form>
}

/** Forms and their addresses. each returns null when the address names a record that does not exist. */
export function modalAt(path: string, search: string, d: Data, signedIn: boolean): { parent: string; body: ReactNode } | null {
  const [a, b, c, ...rest] = path.split('/').filter(Boolean)
  if (rest.length) return null
  const one = !c
  switch (a) {
    case 'settings': return !b ? { parent: '/', body: <Settings /> } : b === 'two-step' && one ? { parent: '/', body: signedIn ? <TwoStep /> : null } : null
    case 'check': return b ? null : { parent: '/', body: <CheckForm /> }
    case 'plan': return b === 'goal' && one ? { parent: '/plan', body: <GoalForm /> } : null
    case 'transactions': {
      if (!b || !one) return null
      if (b === 'new') {
        const f = d.fixed.find(x => x.id === new URLSearchParams(search).get('fixed'))
        return { parent: '/transactions', body: <TxForm tx={f && { type: 'out', cat: f.cat, acc: f.acc, amt: f.amt, note: f.name, fid: f.id }} /> }
      }
      const tx = d.tx.find(x => x.id === b)
      return { parent: '/transactions', body: tx ? (d.debts.some(x => x.id === tx.did) ? <DebtTxForm tx={tx} /> : <TxForm tx={tx} />) : null }
    }
    case 'debts': {
      if (b === 'new' && one) return { parent: '/debts', body: <DebtForm /> }
      return b && c === 'pay' ? { parent: '/debts', body: d.debts.some(x => x.id === b) ? <PayForm id={b} /> : null } : null
    }
    case 'expenses': {
      if (!c) return null
      if (b === 'types') { const cat = d.cats.find(x => x.id === c); return { parent: '/expenses', body: c === 'new' ? <CatForm /> : cat ? <CatForm cat={cat} /> : null } }
      if (b === 'fixed') { const f = d.fixed.find(x => x.id === c); return { parent: '/expenses', body: c === 'new' ? <FixedForm /> : f ? <FixedForm fixed={f} /> : null } }
      return null
    }
    case 'own': {
      if (!b || !one) return null
      const x = d.assets.find(z => z.id === b)
      return { parent: '/own', body: b === 'new' ? <AssetForm /> : x ? <AssetForm asset={x} /> : null }
    }
    default: return null
  }
}
