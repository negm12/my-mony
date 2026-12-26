/** Currencies with two decimal places, which is how amounts are stored. small: what counts as a small expense there. */
export const CURRENCIES = {
  EGP: { small: 100, ar: 'ج.م' }, USD: { small: 5, ar: 'دولار' }, EUR: { small: 5, ar: 'يورو' }, GBP: { small: 4, ar: 'جنيه إسترليني' },
  SAR: { small: 20, ar: 'ر.س' }, AED: { small: 20, ar: 'د.إ' }, QAR: { small: 20, ar: 'ر.ق' }, MAD: { small: 50, ar: 'د.م' },
  TRY: { small: 150, ar: 'ليرة' }, INR: { small: 300, ar: 'روبية' }, CAD: { small: 7, ar: 'دولار كندي' }, AUD: { small: 7, ar: 'دولار أسترالي' }, CHF: { small: 5, ar: 'فرنك' },
} as const
export type Currency = keyof typeof CURRENCIES
export const CODES = Object.keys(CURRENCIES) as Currency[]
export const currency = (c?: string): Currency => (c && c in CURRENCIES ? (c as Currency) : 'EGP')

/** The likely currency from where the device is. Language is not used: many phones in Egypt are set to US English. */
export const guessCurrency = (zone = Intl.DateTimeFormat().resolvedOptions().timeZone): Currency => {
  const near: Record<string, Currency> = {
    'Africa/Cairo': 'EGP', 'Asia/Riyadh': 'SAR', 'Asia/Dubai': 'AED', 'Asia/Qatar': 'QAR', 'Africa/Casablanca': 'MAD', 'Europe/Istanbul': 'TRY',
    'Europe/London': 'GBP', 'Europe/Zurich': 'CHF', 'Asia/Kolkata': 'INR', 'Asia/Calcutta': 'INR', 'America/Toronto': 'CAD', 'America/Vancouver': 'CAD',
  }
  return near[zone] ?? (zone.startsWith('Australia/') ? 'AUD' : zone.startsWith('Europe/') ? 'EUR' : 'USD')
}

// ---------- Plans ----------

/** Kept equal to firestore.rules, which is what really enforces it. */
export const TRIAL_DAYS = 61
const DAY = 864e5
/** Egypt pays in pounds. Every other currency pays in US dollars. */
export const prices = (c: Currency) => (c === 'EGP' ? { cur: 'EGP' as Currency, monthly: 20, yearly: 170 } : { cur: 'USD' as Currency, monthly: 1, yearly: 10 })
export const yearlySaves = (p: { monthly: number; yearly: number }) => Math.round((1 - p.yearly / (p.monthly * 12)) * 100)

/** Times in milliseconds. paid is 0 when nothing was paid. */
export interface Access { start: number; paid: number }
export type Plan = { k: 'open' } | { k: 'trial' | 'paid'; until: number; days: number } | { k: 'ended'; until: number }
/** open: not known yet, or no accounts in use. The database rules still decide. */
export const planOf = (a: Access | null, now: number): Plan => {
  if (!a) return { k: 'open' }
  const trial = a.start + TRIAL_DAYS * DAY, left = (t: number) => Math.ceil((t - now) / DAY)
  if (a.paid > now) return { k: 'paid', until: a.paid, days: left(a.paid) }
  if (trial > now) return { k: 'trial', until: trial, days: left(trial) }
  return { k: 'ended', until: Math.max(trial, a.paid) }
}
