import { initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth'
import {
  clearIndexedDbPersistence, collection, doc, initializeFirestore, onSnapshot, persistentLocalCache,
  persistentMultipleTabManager, terminate, waitForPendingWrites, writeBatch,
} from 'firebase/firestore'
import { firebaseConfig } from './firebase.config'
import type { Store } from './store'
import { LISTS, emptyData, type Data, type Op } from './types'

const app = initializeApp(firebaseConfig)
const auth = getAuth(app)
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ignoreUndefinedProperties: true,
})

export const onUser = (cb: (u: User | null) => void) => onAuthStateChanged(auth, cb)

export const signIn = async () => {
  const google = new GoogleAuthProvider()
  try {
    await signInWithPopup(auth, google)
  } catch (e) {
    const code = (e as { code?: string }).code
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') return signInWithRedirect(auth, google)
    throw e
  }
}

/** Signs out and clears the copy on this device. Throws if changes are still unsent. */
export const leave = async () => {
  await Promise.race([waitForPendingWrites(db), new Promise((_, no) => setTimeout(() => no(new Error('unsynced')), 5000))])
  await signOut(auth)
  await terminate(db)
  await clearIndexedDbPersistence(db).catch(() => {})
  location.reload()
}

export const cloudStore = (uid: string): Store => {
  const me = doc(db, 'users', uid)
  return {
    subscribe(cb, fail) {
      const data: Data = emptyData()
      const waiting = new Set<string>([...LISTS, 'meta'])
      const emit = () => cb(waiting.size ? null : { ...data })
      const bad = (e: unknown) => { console.error(e); fail() }
      const offs = LISTS.map(c =>
        onSnapshot(collection(me, c), s => {
          ;(data as unknown as Record<string, unknown>)[c] = s.docs.map(x => ({ ...x.data(), id: x.id }))
          if (c === 'cats') data.cats.sort((a, b) => a.ord - b.ord)
          waiting.delete(c)
          emit()
        }, bad),
      )
      offs.push(
        onSnapshot(me, { includeMetadataChanges: true }, s => {
          // A missing record from the offline cache does not mean a new user: wait for the server.
          if (!s.exists() && s.metadata.fromCache) return
          data.meta = s.exists() ? (s.data() as Data['meta']) : null
          waiting.delete('meta')
          emit()
        }, bad),
      )
      return () => offs.forEach(f => f())
    },
    async apply(ops: Op[]) {
      const jobs: Promise<void>[] = []
      for (let i = 0; i < ops.length; i += 400) {
        const b = writeBatch(db)
        for (const o of ops.slice(i, i + 400)) {
          const ref = o.c === 'meta' ? me : doc(me, o.c, o.id)
          o.v ? b.set(ref, o.v) : b.delete(ref)
        }
        jobs.push(b.commit())
      }
      await Promise.all(jobs)
    },
  }
}
