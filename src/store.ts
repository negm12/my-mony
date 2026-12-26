import { applyOps } from './logic'
import type { Data, Op } from './types'
import { emptyData } from './types'

export interface Store {
  /** cb gets null until the first full copy of the records has arrived. */
  subscribe(cb: (d: Data | null) => void, fail: () => void): () => void
  /** Resolves once saved online. Offline, it waits; the change already shows. */
  apply(ops: Op[]): Promise<void>
}

const KEY = 'my-money-v1', GUEST = 'my-money-guest', LATER = 'my-money-guest-later', SINCE = 'my-money-guest-since'
const get = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }

// ---------- Guest: records live only in this browser, with no account ----------
export const isGuest = () => get(GUEST) === '1'
export const startGuest = () => {
  localStorage.setItem(GUEST, '1')
  if (!get(SINCE)) localStorage.setItem(SINCE, String(Date.now()))
  localStorage.removeItem(LATER)
  // Asks the browser not to clear the records when space is low.
  void navigator.storage?.persist?.().catch(() => {})
}
export const endGuest = () => { try { localStorage.removeItem(GUEST) } catch { /* nothing stored */ } }
/** Records left from guest use, or null. */
export const guestData = (): Data | null => {
  try { const d = { ...emptyData(), ...JSON.parse(get(KEY) ?? '{}') } as Data; return d.meta ? d : null } catch { return null }
}
export const clearGuestData = () => { try { localStorage.removeItem(KEY) } catch { /* nothing stored */ } }
export const askGuestLater = () => { try { localStorage.setItem(LATER, '1') } catch { /* asks again */ } }
export const guestAsked = () => get(LATER) === '1'

/** Saves in this browser: for guests, and while no Firebase config is set. */
export const localStore = (): Store => {
  let data: Data = emptyData()
  let cb: (d: Data | null) => void = () => {}
  return {
    subscribe(f) {
      try { data = { ...emptyData(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* start empty */ }
      // Guests get the same free period, counted on this device.
      if (isGuest() && !get(SINCE)) startGuest()
      data.access = isGuest() ? { start: Number(get(SINCE)) || Date.now(), paid: 0 } : null
      cb = f
      f(data)
      return () => { cb = () => {} }
    },
    async apply(ops) {
      const next = applyOps(data, ops)
      localStorage.setItem(KEY, JSON.stringify(next))
      data = next
      cb(data)
    },
  }
}
