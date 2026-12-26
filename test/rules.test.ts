// Runs against the Firestore emulator: npm run test:rules
import { beforeEach, describe, expect, it } from 'vitest'

const project = 'demo-my-money', root = `projects/${project}/databases/(default)/documents`
const api = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/`
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
// The emulator accepts unsigned sign-ins, and "owner" skips the rules.
const as = (uid: string) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, aud: project, iss: `https://securetoken.google.com/${project}`, iat: 1, exp: 4102444800, auth_time: 1, firebase: { sign_in_provider: 'password', identities: {} } })}.`
const call = async (who: string | null, method: string, path: string, body?: object) =>
  (await fetch(api + path, { method, headers: { 'content-type': 'application/json', ...(who && { authorization: `Bearer ${who}` }) }, body: body && JSON.stringify(body) })).status
const day = 864e5, at = (ms: number) => ({ timestampValue: new Date(Date.now() + ms).toISOString() })
const access = (fields: object) => call('owner', 'PATCH', `${root}/access/me`, { fields })
const write = (who: string | null, uid = 'me', path = '/tx/a') => call(who, 'PATCH', `${root}/users/${uid}${path}`, { fields: { amt: { integerValue: '5' } } })
const read = (who: string | null, uid = 'me') => call(who, 'GET', `${root}/users/${uid}/tx/a`)
const me = as('me'), other = as('other')

beforeEach(async () => {
  await call('owner', 'DELETE', `${root}/access/me`)
  await call('owner', 'PATCH', `${root}/users/me/tx/a`, { fields: { amt: { integerValue: '1' } } })
})

describe('privacy', () => {
  it('only the owner reads and writes', async () => {
    await access({ start: at(0) })
    expect(await read(me)).toBe(200); expect(await write(me)).toBe(200); expect(await write(me, 'me', '')).toBe(200)
    for (const x of [other, null]) { expect(await read(x)).toBe(403); expect(await write(x)).toBe(403) }
    expect(await call(other, 'GET', `${root}/access/me`)).toBe(403)
  })
})
describe('plans', () => {
  it('the free period allows changes', async () => { await access({ start: at(-60 * day) }); expect(await write(me)).toBe(200) })
  it('after it, records can be read but not added, changed or deleted', async () => {
    await access({ start: at(-62 * day) })
    expect(await read(me)).toBe(200); expect(await write(me)).toBe(403); expect(await write(me, 'me', '/tx/new')).toBe(403); expect(await write(me, 'me', '')).toBe(403)
    expect(await call(me, 'DELETE', `${root}/users/me/tx/a`)).toBe(403)
  })
  it('a paid plan allows changes until it ends', async () => {
    await access({ start: at(-400 * day), paidUntil: at(day) }); expect(await write(me)).toBe(200)
    await access({ start: at(-400 * day), paidUntil: at(-day) }); expect(await write(me)).toBe(403)
    await access({ paidUntil: at(day) }); expect(await write(me)).toBe(200)
  })
  it('people cannot give themselves time', async () => {
    const make = (fields: object, transform = false) => call(me, 'POST', `${root}:commit`, { writes: [{ update: { name: `${root}/access/me`, fields }, currentDocument: { exists: false }, ...(transform && { updateTransforms: [{ fieldPath: 'start', setToServerValue: 'REQUEST_TIME' }] }) }] })
    expect(await make({ start: at(300 * day) })).toBe(403)
    expect(await make({ start: at(0), paidUntil: at(300 * day) })).toBe(403)
    expect(await make({ paidUntil: at(300 * day) }, true)).toBe(403)
    expect(await make({}, true)).toBe(200)
    expect(await call(me, 'GET', `${root}/access/me`)).toBe(200)
    expect(await call(me, 'PATCH', `${root}/access/me`, { fields: { start: at(0), paidUntil: at(day) } })).toBe(403)
    expect(await call(me, 'DELETE', `${root}/access/me`)).toBe(403)
  })
})
