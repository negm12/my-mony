// A screen lock for this device, using its own fingerprint, face or PIN check.
// It hides the app. Signing in to Firebase is still what protects the records online.
const key = (uid: string) => `my-money-lock:${uid}`
const read = (uid: string) => { try { return localStorage.getItem(key(uid)) } catch { return null } }
const random = () => crypto.getRandomValues(new Uint8Array(32))

export const lockSupported = async () => {
  try { return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()) } catch { return false }
}
export const hasLock = (uid: string) => !!read(uid)
export const removeLock = (uid: string) => localStorage.removeItem(key(uid))

export const addLock = async (uid: string, name: string) => {
  const c = (await navigator.credentials.create({
    publicKey: {
      challenge: random(), rp: { name: 'My money' }, user: { id: random(), name, displayName: name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!c) throw new Error('no credential')
  localStorage.setItem(key(uid), btoa(String.fromCharCode(...new Uint8Array(c.rawId))))
}

export const unlock = async (uid: string) => {
  const id = Uint8Array.from(atob(read(uid) ?? ''), c => c.charCodeAt(0))
  const c = (await navigator.credentials.get({
    publicKey: { challenge: random(), allowCredentials: [{ type: 'public-key', id, transports: ['internal'] }], userVerification: 'required', timeout: 60_000 },
  })) as PublicKeyCredential | null
  // Bit 2 of the flags says the person was really checked, not only present.
  return !!c && (new Uint8Array((c.response as AuthenticatorAssertionResponse).authenticatorData)[32] & 4) !== 0
}
