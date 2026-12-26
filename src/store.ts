import { applyOps } from './logic'
import type { Data, Op } from './types'
import { emptyData } from './types'

export interface Store {
  /** cb gets null until the first full copy of the records has arrived. */
  subscribe(cb: (d: Data | null) => void, fail: () => void): () => void
  /** Resolves once saved online. Offline, it waits; the change already shows. */
  apply(ops: Op[]): Promise<void>
}

const KEY = 'my-money-v1'
/** Used only while no Firebase config is set. */
export const localStore = (): Store => {
  let data: Data = emptyData()
  let cb: (d: Data | null) => void = () => {}
  return {
    subscribe(f) {
      try { data = { ...emptyData(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* start empty */ }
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
