import { initializeApp } from 'firebase/app'
import {
  EmailAuthProvider, GoogleAuthProvider, TotpMultiFactorGenerator, createUserWithEmailAndPassword, getAuth, getMultiFactorResolver, getRedirectResult,
  multiFactor, onAuthStateChanged, reauthenticateWithCredential, reauthenticateWithPopup, reauthenticateWithRedirect, reload, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut, updateProfile, type MultiFactorError, type MultiFactorResolver, type TotpSecret, type User,
} from 'firebase/auth'
import {
  clearIndexedDbPersistence, collection, doc, initializeFirestore, onSnapshot, persistentLocalCache,
  persistentMultipleTabManager, serverTimestamp, setDoc, terminate, waitForPendingWrites, writeBatch,
} from 'firebase/firestore'
import { firebaseConfig } from './firebase.config'
import type { Key } from './i18n'
import type { Store } from './store'
import { LISTS, emptyData, type Data, type Op } from './types'

export const app = initializeApp(firebaseConfig)
const auth = getAuth(app)
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ignoreUndefinedProperties: true,
})

export const onUser = (cb: (u: User | null) => void) => onAuthStateChanged(auth, cb)

export interface Who { uid: string; name: string; email: string; verified: boolean; twoStep: boolean; hasPassword: boolean }
export const who = (): Who | null => {
  const u = auth.currentUser
  return u && { uid: u.uid, name: u.displayName ?? '', email: u.email ?? '', verified: u.emailVerified, twoStep: multiFactor(u).enrolledFactors.length > 0, hasPassword: u.providerData.some(p => p.providerId === 'password') }
}
export const signUp = async (name: string, email: string, pass: string, L: 0 | 1) => {
  auth.languageCode = L ? 'ar' : 'en'
  const { user } = await createUserWithEmailAndPassword(auth, email, pass)
  // The account exists now, so a failure here must not look like a failed sign-up.
  await Promise.allSettled([updateProfile(user, { displayName: name }), sendEmailVerification(user)])
}
export const signInEmail = (email: string, pass: string) => signInWithEmailAndPassword(auth, email, pass)

// ---------- Two-step login ----------

// Between the password and the code, Firebase has not signed the person in yet. This holds the half-finished sign-in.
let waiting: MultiFactorResolver | null = null
export const codeNeeded = () => !!waiting
/** True when the sign-in now needs a code from the authenticator app. */
export const askCode = (e: unknown) => {
  if ((e as { code?: string }).code !== 'auth/multi-factor-auth-required') return false
  waiting = getMultiFactorResolver(auth, e as MultiFactorError)
  return true
}
export const finishSignIn = async (code: string) => {
  const hint = waiting?.hints.find(h => h.factorId === TotpMultiFactorGenerator.FACTOR_ID)
  if (!waiting || !hint) throw Object.assign(new Error('no factor'), { code: 'no-factor' })
  await waiting.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code))
  waiting = null
}
/** A Google sign-in that left the page comes back here. */
export const returned = () => getRedirectResult(auth)

/** Reads the account again, since the email is confirmed in another tab. */
export const refreshUser = async () => { await reload(auth.currentUser!); await auth.currentUser!.getIdToken(true) }
export const confirmMe = (pass?: string) => {
  const u = auth.currentUser!
  if (pass == null && sameWindow()) return reauthenticateWithRedirect(u, new GoogleAuthProvider())
  return pass == null ? reauthenticateWithPopup(u, new GoogleAuthProvider()) : reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email!, pass))
}
export const newSecret = async () => {
  const u = auth.currentUser!
  const secret = await TotpMultiFactorGenerator.generateSecret(await multiFactor(u).getSession())
  // Built here because Firebase's own link leaves spaces unescaped, which some apps refuse.
  const app = encodeURIComponent('My money')
  const link = `otpauth://totp/${app}:${encodeURIComponent(u.email ?? 'account')}?secret=${secret.secretKey}&issuer=${app}&algorithm=${secret.hashingAlgorithm}&digits=${secret.codeLength}&period=${secret.codeIntervalSeconds}`
  return { secret, key: secret.secretKey, link }
}
export const twoStepOn = (secret: TotpSecret, code: string) =>
  multiFactor(auth.currentUser!).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code), 'Authenticator app')
export const twoStepOff = async () => {
  const m = multiFactor(auth.currentUser!)
  for (const f of [...m.enrolledFactors]) await m.unenroll(f)
}
export const twoStepError = (e: unknown): Key => ((e as { code?: string }).code === 'auth/operation-not-allowed' ? 'e_mfaoff' : authError(e))

export const resetPassword = async (email: string, L: 0 | 1) => {
  auth.languageCode = L ? 'ar' : 'en'
  await sendPasswordResetEmail(auth, email).catch(e => { if (e.code !== 'auth/user-not-found') throw e })
}
export const confirmAgain = () => sendEmailVerification(auth.currentUser!)
export const authError = (e: unknown): Key => {
  switch ((e as { code?: string }).code) {
    case 'auth/invalid-email': return 'e_email'
    case 'auth/weak-password': case 'auth/password-does-not-meet-requirements': return 'e_weak'
    case 'auth/invalid-credential': case 'auth/wrong-password': case 'auth/user-not-found': return 'e_login'
    case 'auth/email-already-in-use': return 'e_used'
    case 'auth/invalid-verification-code': case 'auth/missing-verification-code': return 'e_code'
    case 'auth/requires-recent-login': case 'auth/user-token-expired': return 'e_old'
    case 'auth/invalid-multi-factor-session': case 'auth/missing-multi-factor-session': case 'auth/code-expired': case 'auth/totp-challenge-timeout': return 'e_start'
    case 'no-factor': return 'e_factor'
    case 'auth/too-many-requests': return 'e_many'
    case 'auth/network-request-failed': return 'e_net'
    case 'google-off': return 'e_google'
    case 'auth/popup-closed-by-user': return 'e_closed'
    case 'auth/unauthorized-domain': return 'e_domain'
    case 'auth/operation-not-allowed': return 'e_off'
    default: return 'loginerr'
  }
}

/** Sign-in works only when the page and Firebase's login page share an address, so other addresses of this app send people here. */
export const mainAddress = () =>
  location.hostname.endsWith('.web.app') && location.hostname !== firebaseConfig.authDomain ? `https://${firebaseConfig.authDomain}${location.pathname}${location.search}` : null

/** An installed app or phone browser opens the Google window apart from this page, and the answer gets lost. There, Google opens in this same window. */
const sameWindow = () =>
  location.hostname === firebaseConfig.authDomain &&
  (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent))

export const signIn = async () => {
  const google = new GoogleAuthProvider()
  if (sameWindow()) return signInWithRedirect(auth, google)
  try {
    await signInWithPopup(auth, google)
  } catch (e) {
    const code = (e as { code?: string }).code
    if (code === 'auth/cancelled-popup-request') return
    if (code === 'auth/operation-not-allowed') throw Object.assign(new Error(code), { code: 'google-off' })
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
  location.replace('/')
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
      // The plan. A problem here never hides the records: the database rules decide what can be changed.
      const access = doc(db, 'access', uid)
      let asked = false
      offs.push(
        onSnapshot(access, { includeMetadataChanges: true }, s => {
          const a = s.data({ serverTimestamps: 'estimate' })
          if (a) data.access = { start: a.start?.toMillis() ?? 0, paid: a.paidUntil?.toMillis() ?? 0 }
          else if (!s.metadata.fromCache && !asked) { asked = true; setDoc(access, { start: serverTimestamp() }).catch(e => console.error(e)) }
          emit()
        }, e => console.error(e)),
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
