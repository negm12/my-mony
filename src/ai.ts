import { GoogleAIBackend, getAI, getGenerativeModel } from 'firebase/ai'
import { ReCaptchaEnterpriseProvider, initializeAppCheck } from 'firebase/app-check'
import { app } from './cloud'
import { aiModel, appCheckSiteKey } from './firebase.config'

export interface Advice { summary: string; reasons: string[]; steps: { title: string; detail: string; saves: number }[] }

let ready = false
const start = () => {
  if (ready) return
  // On localhost the browser console prints a debug token to register in Firebase.
  if (import.meta.env.DEV) (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: false })
  ready = true
}

const text = { type: 'string' }
const schema = {
  type: 'object',
  properties: {
    summary: text,
    reasons: { type: 'array', items: text },
    steps: { type: 'array', items: { type: 'object', properties: { title: text, detail: text, saves: { type: 'number' } }, required: ['title', 'detail', 'saves'] } },
  },
  required: ['summary', 'reasons', 'steps'],
}

/** The answer comes from outside, so its shape is checked before it is shown. */
export const readAdvice = (raw: string): Advice => {
  const a = JSON.parse(raw)
  if (typeof a?.summary !== 'string' || !Array.isArray(a.reasons) || !Array.isArray(a.steps)) throw new Error('bad answer')
  return {
    summary: a.summary,
    reasons: a.reasons.filter((r: unknown) => typeof r === 'string').slice(0, 5),
    steps: a.steps.filter((s: Advice['steps'][number]) => typeof s?.title === 'string' && typeof s.detail === 'string').slice(0, 6)
      .map((s: Advice['steps'][number]) => ({ title: s.title, detail: s.detail, saves: Number.isFinite(s.saves) && s.saves > 0 ? Math.round(s.saves) : 0 })),
  }
}

export const analyze = async (summary: object, question: string, L: 0 | 1) => {
  start()
  const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true }), {
    model: aiModel,
    systemInstruction: `You help one person understand and improve their personal budget.
Use only the figures in the JSON. Amounts are whole units of the currency in the JSON. The latest month is not finished: today and daysLeftInMonth say how far along it is, and income may still arrive.
summary: two or three short sentences saying whether they are saving or short, and why.
reasons: up to four causes, each with its figures.
steps: three to five practical steps, biggest effect first. saves is a realistic monthly saving in that currency, never more than is spent on that item, or 0 when it does not apply.
If months are few, say the picture is still incomplete. Do not recommend loans, investments or financial products. Be kind and direct. No markdown.
Write everything in ${L ? 'simple Egyptian-friendly Arabic' : 'simple English'}.`,
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
  })
  const r = await model.generateContent(`${JSON.stringify(summary)}${question ? `\n\nTheir question: ${question}` : ''}`)
  return readAdvice(r.response.text())
}
